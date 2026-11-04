package com.pulkit.tap2print.printing;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

class JobStateMachineTest {

    private static final Map<JobStatus, Set<JobStatus>> ALLOWED = Map.of(
            JobStatus.CREATED, EnumSet.of(JobStatus.UPLOADING, JobStatus.UPLOAD_FAILED,
                    JobStatus.CANCELLED),
            JobStatus.UPLOADING, EnumSet.of(JobStatus.QUEUED, JobStatus.SCHEDULED,
                    JobStatus.UPLOAD_FAILED, JobStatus.CANCELLED),
            JobStatus.UPLOAD_FAILED, EnumSet.of(JobStatus.UPLOADING, JobStatus.CANCELLED),
            JobStatus.SCHEDULED, EnumSet.of(JobStatus.QUEUED, JobStatus.CANCELLED,
                    JobStatus.EXPIRED),
            JobStatus.QUEUED, EnumSet.of(JobStatus.PRINTING, JobStatus.CANCELLED,
                    JobStatus.EXPIRED),
            JobStatus.PRINTING, EnumSet.of(JobStatus.PRINTED, JobStatus.PRINT_FAILED),
            JobStatus.PRINT_FAILED, EnumSet.of(JobStatus.QUEUED, JobStatus.CANCELLED,
                    JobStatus.EXPIRED),
            JobStatus.PRINTED, EnumSet.of(JobStatus.EXPIRED),
            JobStatus.CANCELLED, EnumSet.noneOf(JobStatus.class),
            JobStatus.EXPIRED, EnumSet.noneOf(JobStatus.class));

    static Stream<Arguments> allPairs() {
        return Stream.of(JobStatus.values())
                .flatMap(from -> Stream.of(JobStatus.values())
                        .map(to -> Arguments.of(from, to,
                                ALLOWED.getOrDefault(from, Set.of()).contains(to))));
    }

    @ParameterizedTest(name = "{0} -> {1} allowed={2}")
    @MethodSource("allPairs")
    void canTransitionToMatchesTheStateMachine(JobStatus from, JobStatus to, boolean allowed) {
        assertThat(from.canTransitionTo(to)).isEqualTo(allowed);
    }
}
