package com.pulkit.tap2print.publicapi;

import com.pulkit.tap2print.common.BadRequestException;
import lombok.RequiredArgsConstructor;
import org.apache.pdfbox.io.MemoryUsageSetting;
import org.apache.pdfbox.multipdf.PDFMergerUtility;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.encryption.InvalidPasswordException;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.graphics.image.LosslessFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.springframework.stereotype.Service;
import org.w3c.dom.Document;
import org.w3c.dom.Node;
import org.xml.sax.SAXException;

import javax.imageio.ImageIO;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@Service
@RequiredArgsConstructor
public class DocumentConversionService {

    public static final String PDF = "application/pdf";
    public static final String JPEG = "image/jpeg";
    public static final String PNG = "image/png";
    public static final String TEXT = "text/plain";
    public static final String DOCX =
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    public static final String LEGACY_DOC = "application/msword";
    public static final String WEBP = "image/webp";
    public static final String ODT = "application/vnd.oasis.opendocument.text";
    public static final String RTF = "application/rtf";
    public static final String PPTX =
            "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    public static final String XLSX =
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    private static final Set<String> SUPPORTED = Set.of(
            PDF, JPEG, PNG, TEXT, DOCX, LEGACY_DOC, ODT, RTF, PPTX, XLSX);

    private static final Map<String, String> EXTENSIONS = Map.ofEntries(
            Map.entry(PDF, "pdf"),
            Map.entry(JPEG, "jpg"),
            Map.entry(PNG, "png"),
            Map.entry(TEXT, "txt"),
            Map.entry(DOCX, "docx"),
            Map.entry(LEGACY_DOC, "doc"),
            Map.entry(ODT, "odt"),
            Map.entry(RTF, "rtf"),
            Map.entry(PPTX, "pptx"),
            Map.entry(XLSX, "xlsx"));

    private static final Set<String> LIBREOFFICE_REQUIRED = Set.of(
            LEGACY_DOC, ODT, RTF, PPTX, XLSX);

    private static final int MAX_TEXT_CHARS = 2_000_000;
    private static final int MAX_ZIP_ENTRIES = 512;
    private static final long MAX_DOCX_XML_BYTES = 20L * 1024 * 1024;
    private static final long MAX_ZIP_UNCOMPRESSED_BYTES = 50L * 1024 * 1024;
    private static final int MAX_IMAGE_DIMENSION = 20_000;

    private static final float MARGIN = 48f;
    private static final float FONT_SIZE = 11f;
    private static final float LEADING = 15f;

    private static final byte[] PNG_MAGIC =
            {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A};
    private static final byte[] OLE_MAGIC =
            {(byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0,
                    (byte) 0xA1, (byte) 0xB1, 0x1A, (byte) 0xE1};

    private final LibreOfficeConverter libreOfficeConverter;

    public static String normalizeContentType(String raw) {
        if (raw == null) {
            return null;
        }
        String value = raw.trim().toLowerCase(Locale.ROOT);
        int semicolon = value.indexOf(';');
        if (semicolon >= 0) {
            value = value.substring(0, semicolon).trim();
        }
        if (value.equals("image/jpg")) {
            return JPEG;
        }
        if (value.equals("application/rtf") || value.equals("text/rtf")) {
            return RTF;
        }
        return value;
    }

    public static boolean isSupported(String contentType) {
        return SUPPORTED.contains(contentType);
    }

    public static boolean isLegacyWord(String contentType) {
        return LEGACY_DOC.equals(contentType);
    }

    public static boolean isServerConverted(String contentType) {
        return contentType != null && LIBREOFFICE_REQUIRED.contains(contentType)
                || TEXT.equals(contentType) || DOCX.equals(contentType);
    }

    public ConvertedDocument convert(byte[] raw, String contentType, int maxPages) {
        if (raw == null || raw.length == 0) {
            throw new BadRequestException("Uploaded document is empty");
        }
        return switch (contentType) {
            case PDF -> validatePdf(raw, maxPages);
            case JPEG -> validateImage(raw, JPEG, maxPages);
            case PNG -> validateImage(raw, PNG, maxPages);
            case TEXT -> convertText(raw, maxPages);
            case DOCX -> convertDocx(raw, maxPages);
            case LEGACY_DOC -> convertOffice(raw, LEGACY_DOC, maxPages,
                    validateLegacyDoc(raw), false);
            case ODT -> convertOffice(raw, ODT, maxPages, validateOdt(raw), false);
            case RTF -> convertOffice(raw, RTF, maxPages, validateRtf(raw), false);
            case PPTX -> convertOffice(raw, PPTX, maxPages, validatePptx(raw), false);
            case XLSX -> convertOffice(raw, XLSX, maxPages, validateXlsx(raw), false);
            default -> throw new BadRequestException("Unsupported file type");
        };
    }

    public ConvertedDocument mergePdfs(List<byte[]> pdfs, int maxPages) {
        if (pdfs == null || pdfs.isEmpty()) {
            throw new BadRequestException("At least one document is required");
        }
        if (pdfs.size() == 1) {
            return validatePdf(pdfs.get(0), maxPages);
        }
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            PDFMergerUtility merger = new PDFMergerUtility();
            merger.setDestinationStream(out);
            for (byte[] pdf : pdfs) {
                merger.addSource(new ByteArrayInputStream(pdf));
            }
            merger.mergeDocuments(MemoryUsageSetting.setupMainMemoryOnly());
            return validatePdf(out.toByteArray(), maxPages);
        } catch (BadRequestException e) {
            throw e;
        } catch (IOException e) {
            throw new BadRequestException("Documents could not be merged");
        }
    }

    private ConvertedDocument convertText(byte[] raw, int maxPages) {
        String text = decodeText(raw);
        if (libreOfficeConverter.isAvailable()) {
            try {
                return convertWithLibreOffice(raw, TEXT, maxPages);
            } catch (LibreOfficeConverter.UnavailableException e) {
                return textToPdf(text, maxPages);
            }
        }
        return textToPdf(text, maxPages);
    }

    private ConvertedDocument convertDocx(byte[] raw, int maxPages) {
        String text = extractDocxText(raw);
        if (libreOfficeConverter.isAvailable()) {
            try {
                return convertWithLibreOffice(raw, DOCX, maxPages);
            } catch (LibreOfficeConverter.UnavailableException e) {
                return textToPdf(text, maxPages);
            }
        }
        return textToPdf(text, maxPages);
    }

    private ConvertedDocument convertOffice(byte[] raw, String contentType, int maxPages,
                                            boolean valid, boolean fallbackAllowed) {
        if (!valid) {
            throw new BadRequestException("Invalid or corrupt document");
        }
        if (!libreOfficeConverter.isAvailable()) {
            throw new BadRequestException(
                    "Document conversion is temporarily unavailable for this file type");
        }
        return convertWithLibreOffice(raw, contentType, maxPages);
    }

    private ConvertedDocument convertWithLibreOffice(byte[] raw, String contentType,
                                                     int maxPages) {
        String extension = EXTENSIONS.get(contentType);
        try {
            byte[] pdf = libreOfficeConverter.convertToPdf(raw, extension);
            return validatePdf(pdf, maxPages);
        } catch (LibreOfficeConverter.UnavailableException e) {
            throw new BadRequestException(
                    "Document conversion is temporarily unavailable for this file type");
        } catch (LibreOfficeConverter.ConversionException e) {
            throw new BadRequestException(
                    "Document is corrupt, password-protected, or could not be converted");
        }
    }

    private ConvertedDocument validatePdf(byte[] raw, int maxPages) {
        if (!hasMagic(raw, '%', 'P', 'D', 'F', '-')) {
            throw new BadRequestException("Only PDF uploads are allowed");
        }
        try (PDDocument pdf = PDDocument.load(new ByteArrayInputStream(raw), MemoryUsageSetting.setupMainMemoryOnly())) {
            if (pdf.isEncrypted()) {
                throw new BadRequestException("Encrypted PDFs are not supported");
            }
            int pageCount = pdf.getNumberOfPages();
            if (pageCount < 1) {
                throw new BadRequestException("PDF has no pages");
            }
            if (maxPages > 0 && pageCount > maxPages) {
                throw new BadRequestException("PDF exceeds the shop page limit");
            }
            return new ConvertedDocument(raw, pageCount);
        } catch (InvalidPasswordException e) {
            throw new BadRequestException("Encrypted PDFs are not supported");
        } catch (IOException e) {
            throw new BadRequestException("Invalid or corrupt PDF");
        }
    }

    private ConvertedDocument validateImage(byte[] raw, String contentType, int maxPages) {
        if (contentType.equals(JPEG) && !hasMagic(raw, 0xFF, 0xD8, 0xFF)) {
            throw new BadRequestException("Invalid or corrupt image");
        }
        if (contentType.equals(PNG) && !startsWith(raw, PNG_MAGIC)) {
            throw new BadRequestException("Invalid or corrupt image");
        }
        BufferedImage image;
        try (InputStream input = new ByteArrayInputStream(raw)) {
            image = ImageIO.read(input);
        } catch (IOException e) {
            throw new BadRequestException("Invalid or corrupt image");
        }
        if (image == null || image.getWidth() < 1 || image.getHeight() < 1) {
            throw new BadRequestException("Invalid or corrupt image");
        }
        if (image.getWidth() > MAX_IMAGE_DIMENSION || image.getHeight() > MAX_IMAGE_DIMENSION) {
            throw new BadRequestException("Image dimensions are too large");
        }
        if (maxPages < 1) {
            throw new BadRequestException("Document exceeds the shop page limit");
        }
        try (PDDocument pdf = new PDDocument()) {
            boolean landscape = image.getWidth() > image.getHeight();
            PDRectangle size = landscape
                    ? new PDRectangle(PDRectangle.A4.getHeight(), PDRectangle.A4.getWidth())
                    : PDRectangle.A4;
            PDPage page = new PDPage(size);
            pdf.addPage(page);
            PDImageXObject pdfImage = LosslessFactory.createFromImage(pdf, image);
            float maxWidth = size.getWidth() - 2 * MARGIN;
            float maxHeight = size.getHeight() - 2 * MARGIN;
            float scale = Math.min(maxWidth / image.getWidth(), maxHeight / image.getHeight());
            float width = image.getWidth() * scale;
            float height = image.getHeight() * scale;
            float x = (size.getWidth() - width) / 2f;
            float y = (size.getHeight() - height) / 2f;
            try (PDPageContentStream content = new PDPageContentStream(pdf, page)) {
                content.drawImage(pdfImage, x, y, width, height);
            }
            return save(pdf);
        } catch (IOException e) {
            throw new BadRequestException("Invalid or corrupt image");
        }
    }

    private ConvertedDocument textToPdf(String text, int maxPages) {
        String sanitized = sanitizeText(text);
        if (sanitized.length() > MAX_TEXT_CHARS) {
            throw new BadRequestException("Document text is too large");
        }
        PDFont font = PDType1Font.HELVETICA;
        List<String> lines = wrap(sanitized, font);
        int linesPerPage = Math.max(1, (int) ((PDRectangle.A4.getHeight() - 2 * MARGIN) / LEADING));
        int pageCount = Math.max(1, (int) Math.ceil(lines.size() / (double) linesPerPage));
        if (pageCount > maxPages) {
            throw new BadRequestException("Document exceeds the shop page limit");
        }
        try (PDDocument pdf = new PDDocument()) {
            int index = 0;
            for (int pageIndex = 0; pageIndex < pageCount; pageIndex++) {
                PDPage page = new PDPage(PDRectangle.A4);
                pdf.addPage(page);
                try (PDPageContentStream content = new PDPageContentStream(pdf, page)) {
                    content.beginText();
                    content.setFont(font, FONT_SIZE);
                    content.newLineAtOffset(MARGIN, PDRectangle.A4.getHeight() - MARGIN);
                    int end = Math.min(lines.size(), index + linesPerPage);
                    for (; index < end; index++) {
                        content.showText(lines.get(index));
                        content.newLineAtOffset(0, -LEADING);
                    }
                    content.endText();
                }
            }
            return save(pdf);
        } catch (IOException e) {
            throw new BadRequestException("Document could not be converted");
        }
    }

    private boolean validateLegacyDoc(byte[] raw) {
        return startsWith(raw, OLE_MAGIC) || startsRtf(raw);
    }

    private boolean validateOdt(byte[] raw) {
        return validateZipPackage(raw, Set.of("content.xml"));
    }

    private boolean validateRtf(byte[] raw) {
        return startsRtf(raw);
    }

    private boolean validatePptx(byte[] raw) {
        return validateZipPackage(raw, Set.of("[Content_Types].xml", "ppt/presentation.xml"));
    }

    private boolean validateXlsx(byte[] raw) {
        return validateZipPackage(raw, Set.of("[Content_Types].xml", "xl/workbook.xml"));
    }

    private boolean startsRtf(byte[] raw) {
        if (raw == null) {
            return false;
        }
        int offset = 0;
        if (raw.length >= 3 && (raw[0] & 0xFF) == 0xEF && (raw[1] & 0xFF) == 0xBB
                && (raw[2] & 0xFF) == 0xBF) {
            offset = 3;
        }
        while (offset < raw.length && (raw[offset] == ' ' || raw[offset] == '\r'
                || raw[offset] == '\n' || raw[offset] == '\t')) {
            offset++;
        }
        return raw.length - offset >= 5 && raw[offset] == '{' && raw[offset + 1] == '\\'
                && raw[offset + 2] == 'r' && raw[offset + 3] == 't'
                && raw[offset + 4] == 'f';
    }

    private boolean validateZipPackage(byte[] raw, Set<String> requiredEntries) {
        if (!hasMagic(raw, 'P', 'K', 0x03, 0x04)) {
            return false;
        }
        Set<String> found = new HashSet<>();
        long totalUncompressed = 0;
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(raw))) {
            ZipEntry entry;
            int entries = 0;
            while ((entry = zip.getNextEntry()) != null) {
                entries++;
                if (entries > MAX_ZIP_ENTRIES) {
                    return false;
                }
                if (requiredEntries.contains(entry.getName())) {
                    found.add(entry.getName());
                }
                long remaining = MAX_ZIP_UNCOMPRESSED_BYTES - totalUncompressed;
                if (remaining <= 0) {
                    return false;
                }
                totalUncompressed += drain(zip, remaining);
                zip.closeEntry();
            }
        } catch (IOException e) {
            return false;
        }
        return found.containsAll(requiredEntries);
    }

    private List<String> wrap(String text, PDFont font) {
        List<String> lines = new ArrayList<>();
        float maxWidth = PDRectangle.A4.getWidth() - 2 * MARGIN;
        StringBuilder line = new StringBuilder();
        float width = 0f;
        for (int i = 0; i < text.length(); i++) {
            char value = text.charAt(i);
            if (value == '\n') {
                lines.add(line.toString());
                line.setLength(0);
                width = 0f;
                continue;
            }
            float charWidth = characterWidth(font, value);
            if (width + charWidth > maxWidth && line.length() > 0) {
                lines.add(line.toString());
                line.setLength(0);
                width = 0f;
            }
            line.append(value);
            width += charWidth;
        }
        lines.add(line.toString());
        return lines;
    }

    private float characterWidth(PDFont font, char value) {
        try {
            return font.getStringWidth(String.valueOf(value)) / 1000f * FONT_SIZE;
        } catch (IOException | IllegalArgumentException e) {
            return FONT_SIZE / 2f;
        }
    }

    private String sanitizeText(String text) {
        String normalized = text.replace("\r\n", "\n").replace('\r', '\n');
        StringBuilder out = new StringBuilder(normalized.length());
        for (int i = 0; i < normalized.length(); i++) {
            char value = normalized.charAt(i);
            if (value == '\n') {
                out.append('\n');
            } else if (value == '\t') {
                out.append("    ");
            } else if (value >= 0x20 && value <= 0xFF && (value < 0x7F || value >= 0xA0)) {
                out.append(value);
            } else {
                out.append('?');
            }
        }
        return out.toString();
    }

    private String decodeText(byte[] raw) {
        if (containsNul(raw)) {
            throw new BadRequestException("Text file contains binary data");
        }
        if (raw.length >= 2 && raw[0] == (byte) 0xFF && raw[1] == (byte) 0xFE) {
            return new String(raw, 2, raw.length - 2, StandardCharsets.UTF_16LE);
        }
        if (raw.length >= 2 && raw[0] == (byte) 0xFE && raw[1] == (byte) 0xFF) {
            return new String(raw, 2, raw.length - 2, StandardCharsets.UTF_16BE);
        }
        try {
            String text = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(raw))
                    .toString();
            return text.startsWith("\uFEFF") ? text.substring(1) : text;
        } catch (CharacterCodingException e) {
            throw new BadRequestException("Text file must be valid UTF-8");
        }
    }

    private String extractDocxText(byte[] raw) {
        if (!hasMagic(raw, 'P', 'K', 0x03, 0x04)) {
            throw new BadRequestException("Invalid .docx document");
        }
        byte[] documentXml = null;
        boolean hasContentTypes = false;
        long totalUncompressed = 0;
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(raw))) {
            ZipEntry entry;
            int entries = 0;
            while ((entry = zip.getNextEntry()) != null) {
                entries++;
                if (entries > MAX_ZIP_ENTRIES) {
                    throw new BadRequestException("Invalid .docx document");
                }
                String name = entry.getName();
                if ("[Content_Types].xml".equals(name)) {
                    hasContentTypes = true;
                }
                if ("word/document.xml".equals(name)) {
                    documentXml = readEntry(zip, MAX_DOCX_XML_BYTES);
                    totalUncompressed += documentXml.length;
                } else {
                    totalUncompressed += drain(zip, MAX_ZIP_UNCOMPRESSED_BYTES - totalUncompressed);
                }
                if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
                    throw new BadRequestException("Invalid .docx document");
                }
                zip.closeEntry();
            }
        } catch (IOException e) {
            throw new BadRequestException("Invalid .docx document");
        }
        if (!hasContentTypes || documentXml == null) {
            throw new BadRequestException("Invalid .docx document");
        }
        return parseDocxXml(documentXml);
    }

    private String parseDocxXml(byte[] xml) {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            factory.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd",
                    false);
            factory.setXIncludeAware(false);
            factory.setExpandEntityReferences(false);
            Document document = factory.newDocumentBuilder()
                    .parse(new ByteArrayInputStream(xml));
            StringBuilder text = new StringBuilder();
            walk(document.getDocumentElement(), text);
            if (text.length() > MAX_TEXT_CHARS) {
                throw new BadRequestException("Document text is too large");
            }
            return text.toString();
        } catch (ParserConfigurationException | SAXException | IOException e) {
            throw new BadRequestException("Invalid .docx document");
        }
    }

    private void walk(Node node, StringBuilder text) {
        if (text.length() > MAX_TEXT_CHARS) {
            return;
        }
        if (node.getNodeType() == Node.ELEMENT_NODE) {
            String local = node.getLocalName();
            if ("p".equals(local)) {
                text.append('\n');
            } else if ("t".equals(local)) {
                text.append(node.getTextContent());
                return;
            } else if ("tab".equals(local)) {
                text.append('\t');
                return;
            } else if ("br".equals(local) || "cr".equals(local)) {
                text.append('\n');
                return;
            }
        }
        for (Node child = node.getFirstChild(); child != null; child = child.getNextSibling()) {
            walk(child, text);
        }
    }

    private byte[] readEntry(InputStream input, long maxBytes) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        long total = 0;
        int read;
        while ((read = input.read(buffer)) != -1) {
            total += read;
            if (total > maxBytes) {
                throw new IOException("Entry exceeds limit");
            }
            out.write(buffer, 0, read);
        }
        return out.toByteArray();
    }

    private long drain(InputStream input, long maxBytes) throws IOException {
        byte[] buffer = new byte[8192];
        long total = 0;
        int read;
        while ((read = input.read(buffer)) != -1) {
            total += read;
            if (total > maxBytes) {
                throw new IOException("Zip entry exceeds limit");
            }
        }
        return total;
    }

    private boolean containsNul(byte[] raw) {
        int limit = Math.min(raw.length, 8192);
        for (int i = 0; i < limit; i++) {
            if (raw[i] == 0) {
                return true;
            }
        }
        return false;
    }

    private ConvertedDocument save(PDDocument pdf) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        pdf.save(out);
        return new ConvertedDocument(out.toByteArray(), pdf.getNumberOfPages());
    }

    private boolean hasMagic(byte[] data, int... prefix) {
        if (data.length < prefix.length) {
            return false;
        }
        for (int i = 0; i < prefix.length; i++) {
            if ((data[i] & 0xFF) != (prefix[i] & 0xFF)) {
                return false;
            }
        }
        return true;
    }

    private boolean startsWith(byte[] data, byte[] prefix) {
        if (data.length < prefix.length) {
            return false;
        }
        for (int i = 0; i < prefix.length; i++) {
            if (data[i] != prefix[i]) {
                return false;
            }
        }
        return true;
    }

    public record ConvertedDocument(byte[] bytes, int pageCount) {
    }
}
