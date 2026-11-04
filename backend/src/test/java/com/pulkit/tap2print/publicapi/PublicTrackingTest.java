package com.pulkit.tap2print.publicapi;

import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.printing.CloudStatus;
import com.pulkit.tap2print.printing.JobStatus;
import com.pulkit.tap2print.printing.PrintingJob;
import com.pulkit.tap2print.publicapi.dto.PublicTrackingResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;

import static org.assertj.core.api.Assertions.assertThat;

@Import(TestClockConfig.class)
class PublicTrackingTest extends PublicFlowTestBase {

    @Test
    void trackingDoesNotLeakDocumentOrInternalIds() throws Exception {
        AuthResponse owner = registerUser("trackleak@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Track Leak Shop");
        CompletedJob completed = completeUpload(owner, shop.id(), 1);
        PrintingJob job = job(completed.jobId());

        PublicTrackingResponse tracking = track(completed.trackingToken());
        assertThat(tracking.status()).isEqualTo(JobStatus.QUEUED);
        assertThat(tracking.pageCount()).isEqualTo(1);
        assertThat(tracking.shopName()).isEqualTo("Track Leak Shop");
        assertThat(tracking.timeline()).isNotEmpty();

        String body = mockMvc.perform(org.springframework.test.web.servlet.request
                        .MockMvcRequestBuilders.get("/api/v1/public/track/{token}",
                                completed.trackingToken()))
                .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("test.pdf");
        assertThat(body).doesNotContain(job.getDocument().getObjectKey());
        assertThat(body).doesNotContain("filename");
        assertThat(body).doesNotContain("objectKey");
        assertThat(body).doesNotContain(shop.id());
    }

    @Test
    void deleteNowCancelsQueuedJobAndDeletesObject() throws Exception {
        AuthResponse owner = registerUser("trackdelete@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Track Delete Shop");
        CompletedJob completed = completeUpload(owner, shop.id(), 1);
        PrintingJob before = job(completed.jobId());

        deleteDocument(completed.trackingToken(), 204);

        PrintingJob after = job(completed.jobId());
        assertThat(after.getStatus()).isEqualTo(JobStatus.CANCELLED);
        assertThat(after.getDocument().getCloudStatus()).isEqualTo(CloudStatus.DELETED);
        assertThat(after.getDocument().getDeletedAt()).isNotNull();
        assertThat(storage.contains(before.getDocument().getObjectKey())).isFalse();

        PublicTrackingResponse tracking = track(completed.trackingToken());
        assertThat(tracking.status()).isEqualTo(JobStatus.CANCELLED);
        assertThat(tracking.documentDeletedAt()).isNotNull();
    }

    @Test
    void deleteNowIsRejectedWhilePrinting() throws Exception {
        AuthResponse owner = registerUser("trackprinting@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Track Printing Shop");
        DeviceResponse device = registerDevice(owner, shop.id(), "Track Device");
        CompletedJob completed = completeUpload(owner, shop.id(), 1);

        claim(owner, completed.jobId(), device.id());
        assertThat(jobStatus(completed.jobId())).isEqualTo(JobStatus.PRINTING);

        deleteDocument(completed.trackingToken(), 409);
        assertThat(jobStatus(completed.jobId())).isEqualTo(JobStatus.PRINTING);
    }
}
