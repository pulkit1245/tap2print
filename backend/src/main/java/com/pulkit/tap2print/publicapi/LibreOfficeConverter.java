package com.pulkit.tap2print.publicapi;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

/**
 * Runs LibreOffice headless in an isolated temporary directory per conversion job.
 * Never logs file names, contents or process output.
 */
@Component
public class LibreOfficeConverter {

    private static final String[] FLAGS = {
            "--headless",
            "--norestore",
            "--nologo",
            "--nodefault",
            "--nofirststartwizard"
    };

    @Value("${app.conversion.libreoffice-path:soffice}")
    private String configuredPath = "soffice";

    @Value("${app.conversion.timeout-seconds:30}")
    private long timeoutSeconds = 30;

    @Value("${app.conversion.max-output-bytes:104857600}")
    private long maxOutputBytes = 100L * 1024L * 1024L;

    public boolean isAvailable() {
        return findExecutable() != null;
    }

    public String executablePath() {
        return findExecutable();
    }

    public void setTimeoutSeconds(long timeoutSeconds) {
        this.timeoutSeconds = timeoutSeconds;
    }

    public byte[] convertToPdf(byte[] raw, String extension) {
        String executable = findExecutable();
        if (executable == null) {
            throw new UnavailableException("LibreOffice is not available");
        }
        if (raw == null || raw.length == 0) {
            throw new ConversionException("Empty document");
        }
        String safeExtension = extension == null ? "bin"
                : extension.replaceAll("[^a-zA-Z0-9]", "").toLowerCase(Locale.ROOT);
        if (safeExtension.isEmpty()) {
            safeExtension = "bin";
        }
        Path workDir = null;
        Path profileDir = null;
        try {
            workDir = Files.createTempDirectory("tap2print-lo-");
            Path inputDir = Files.createDirectories(workDir.resolve("in"));
            Path outputDir = Files.createDirectories(workDir.resolve("out"));
            Path homeDir = Files.createDirectories(workDir.resolve("home"));
            profileDir = Paths.get(System.getProperty("java.io.tmpdir"))
                    .resolve("lo-" + UUID.randomUUID());
            String inputName = "doc-" + UUID.randomUUID() + "." + safeExtension;
            Path inputFile = inputDir.resolve(inputName);
            Files.write(inputFile, raw);

            List<String> command = new ArrayList<>();
            command.add(executable);
            for (String flag : FLAGS) {
                command.add(flag);
            }
            command.add("-env:UserInstallation=" + profileDir.toUri());
            command.add("--convert-to");
            command.add("pdf");
            command.add("--outdir");
            command.add(outputDir.toString());
            command.add(inputFile.toString());

            ProcessBuilder builder = new ProcessBuilder(command);
            builder.redirectOutput(ProcessBuilder.Redirect.DISCARD);
            builder.redirectError(ProcessBuilder.Redirect.DISCARD);
            builder.directory(workDir.toFile());
            builder.environment().put("HOME", homeDir.toString());
            Process process = builder.start();
            boolean finished;
            try {
                finished = process.waitFor(Math.max(timeoutSeconds, 1L), TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                destroy(process);
                throw new ConversionException("Document conversion was interrupted");
            }
            if (!finished) {
                destroy(process);
                throw new ConversionException("Document conversion timed out");
            }
            if (process.exitValue() != 0) {
                throw new ConversionException("Document conversion failed");
            }

            Path pdf = findPdf(outputDir);
            if (pdf == null) {
                throw new ConversionException("Document conversion produced no output");
            }
            long size = Files.size(pdf);
            if (size < 1 || size > maxOutputBytes) {
                throw new ConversionException("Converted document is too large");
            }
            return Files.readAllBytes(pdf);
        } catch (IOException e) {
            throw new ConversionException("Document conversion failed");
        } finally {
            deleteTree(workDir);
            deleteTree(profileDir);
        }
    }

    private void destroy(Process process) {
        try {
            process.destroyForcibly();
            process.waitFor(5, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (RuntimeException ignored) {
            // best effort kill
        }
    }

    private Path findPdf(Path outputDir) throws IOException {
        if (outputDir == null || !Files.isDirectory(outputDir)) {
            return null;
        }
        try (Stream<Path> entries = Files.list(outputDir)) {
            return entries
                    .filter(Files::isRegularFile)
                    .filter(path -> path.getFileName().toString().toLowerCase(Locale.ROOT)
                            .endsWith(".pdf"))
                    .findFirst()
                    .orElse(null);
        }
    }

    private void deleteTree(Path root) {
        if (root == null || !Files.exists(root)) {
            return;
        }
        try (Stream<Path> paths = Files.walk(root)) {
            paths.sorted(Comparator.reverseOrder()).forEach(path -> {
                try {
                    Files.deleteIfExists(path);
                } catch (IOException ignored) {
                    // best effort cleanup of isolated temp directory
                }
            });
        } catch (IOException ignored) {
            // best effort cleanup
        }
    }

    private String findExecutable() {
        String configured = configuredPath == null ? "" : configuredPath.trim();
        if (!configured.isEmpty()) {
            if (configured.contains("/") || configured.contains("\\")) {
                Path path = Paths.get(configured);
                if (Files.isRegularFile(path)) {
                    return path.toAbsolutePath().toString();
                }
            } else {
                String onPath = searchPath(configured);
                if (onPath != null) {
                    return onPath;
                }
            }
        }
        String[] candidates = {"soffice", "libreoffice", "soffice.exe", "libreoffice.exe"};
        for (String candidate : candidates) {
            String found = searchPath(candidate);
            if (found != null) {
                return found;
            }
        }
        String[] commonPaths = {
                "/usr/bin/soffice",
                "/usr/bin/libreoffice",
                "/usr/lib/libreoffice/program/soffice",
                "/opt/libreoffice/program/soffice",
                "/Applications/LibreOffice.app/Contents/MacOS/soffice",
                "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
                "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe"
        };
        for (String candidate : commonPaths) {
            Path path = Paths.get(candidate);
            if (Files.isRegularFile(path)) {
                return path.toString();
            }
        }
        return null;
    }

    private String searchPath(String name) {
        String pathEnv = System.getenv("PATH");
        if (pathEnv == null || pathEnv.isBlank()) {
            return null;
        }
        for (String entry : pathEnv.split(java.util.regex.Pattern.quote(File.pathSeparator))) {
            if (entry.isBlank()) {
                continue;
            }
            try {
                Path candidate = Paths.get(entry, name);
                if (Files.isRegularFile(candidate)) {
                    return candidate.toAbsolutePath().toString();
                }
            } catch (RuntimeException ignored) {
                // skip invalid PATH entry
            }
        }
        return null;
    }

    public static class UnavailableException extends RuntimeException {
        public UnavailableException(String message) {
            super(message);
        }
    }

    public static class ConversionException extends RuntimeException {
        public ConversionException(String message) {
            super(message);
        }
    }
}
