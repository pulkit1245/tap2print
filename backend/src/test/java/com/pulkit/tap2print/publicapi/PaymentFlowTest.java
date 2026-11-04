package com.pulkit.tap2print.publicapi;

import com.pulkit.tap2print.audit.AuditEvent;
import com.pulkit.tap2print.audit.AuditEventType;
import com.pulkit.tap2print.auth.dto.AuthResponse;
import com.pulkit.tap2print.devices.dto.DeviceResponse;
import com.pulkit.tap2print.events.ShopEventType;
import com.pulkit.tap2print.events.dto.ShopEventResponse;
import com.pulkit.tap2print.payments.PaymentMethod;
import com.pulkit.tap2print.payments.PaymentStatus;
import com.pulkit.tap2print.payments.dto.MarkPaidRequest;
import com.pulkit.tap2print.payments.dto.SelectPaymentMethodRequest;
import com.pulkit.tap2print.payments.dto.UpiIntentResponse;
import com.pulkit.tap2print.payments.dto.UpiSubmittedRequest;
import com.pulkit.tap2print.printing.dto.ClaimResponse;
import com.pulkit.tap2print.printing.dto.PrintingJobResponse;
import com.pulkit.tap2print.publicapi.dto.PublicTrackingResponse;
import com.pulkit.tap2print.receipts.dto.ReceiptResponse;
import com.pulkit.tap2print.shops.dto.ShopResponse;
import com.pulkit.tap2print.shops.dto.UpdateShopSettingsRequest;
import com.pulkit.tap2print.support.TestClockConfig;
import com.pulkit.tap2print.users.Role;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestClockConfig.class)
class PaymentFlowTest extends PublicFlowTestBase {

    @Test
    void customerSelectsCashOrUpiAndShopkeeperMarksPaid() throws Exception {
        AuthResponse owner = registerUser("payowner@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Payment Shop");
        setPaymentSettings(owner, shop.id(), "shop@okaxis", "My Print Shop", true, true);
        CompletedJob job = completeUpload(owner, shop.id(), 2);

        PublicTrackingResponse tracking = track(job.trackingToken());
        assertThat(tracking.amountDueMinor()).isEqualTo(400L);
        assertThat(tracking.paymentStatus()).isEqualTo(PaymentStatus.UNPAID);
        assertThat(tracking.upiEnabled()).isTrue();
        assertThat(tracking.cashEnabled()).isTrue();
        assertThat(tracking.upiPayeeName()).isEqualTo("My Print Shop");
        assertThat(tracking.upiId()).isEqualTo("shop@okaxis");

        PublicTrackingResponse cash = selectMethod(job.trackingToken(), PaymentMethod.CASH);
        assertThat(cash.paymentMethod()).isEqualTo(PaymentMethod.CASH);
        assertThat(cash.paymentStatus()).isEqualTo(PaymentStatus.UNPAID);

        UpiIntentResponse intent = upiIntent(job.trackingToken());
        assertThat(intent.amountMinor()).isEqualTo(400L);
        assertThat(intent.currency()).isEqualTo("INR");
        assertThat(intent.upiId()).isEqualTo("shop@okaxis");
        assertThat(intent.payeeName()).isEqualTo("My Print Shop");
        assertThat(intent.upiUri()).startsWith("upi://pay?")
                .contains("pa=shop%40okaxis")
                .contains("am=4.00")
                .contains("cu=INR")
                .contains("pn=My+Print+Shop")
                .contains("tn=Order+");

        PublicTrackingResponse pending = submitUpi(job.trackingToken(), "UTR123456");
        assertThat(pending.paymentMethod()).isEqualTo(PaymentMethod.UPI);
        assertThat(pending.paymentStatus()).isEqualTo(PaymentStatus.PENDING_VERIFICATION);
        assertThat(pending.paymentReference()).isEqualTo("UTR123456");

        PrintingJobResponse paid = markPaid(owner, job.jobId(),
                new MarkPaidRequest(PaymentMethod.UPI, "UTR123456"));
        assertThat(paid.paymentStatus()).isEqualTo(PaymentStatus.PAID);
        assertThat(paid.paymentMethod()).isEqualTo(PaymentMethod.UPI);
        assertThat(paid.paymentReference()).isEqualTo("UTR123456");
        assertThat(paid.paidAt()).isNotNull();
        assertThat(paid.amountDueMinor()).isEqualTo(400L);

        PublicTrackingResponse afterPaid = track(job.trackingToken());
        assertThat(afterPaid.paymentStatus()).isEqualTo(PaymentStatus.PAID);
        assertThat(afterPaid.paidAt()).isNotNull();

        // Selecting a method after PAID is a no-op from the public endpoint.
        PublicTrackingResponse immutable = selectMethod(job.trackingToken(), PaymentMethod.CASH);
        assertThat(immutable.paymentStatus()).isEqualTo(PaymentStatus.PAID);

        PrintingJobResponse reset = reset(owner, job.jobId());
        assertThat(reset.paymentStatus()).isEqualTo(PaymentStatus.UNPAID);
        assertThat(reset.paymentMethod()).isNull();
        assertThat(reset.paymentReference()).isNull();
        assertThat(reset.paidAt()).isNull();

        assertPaymentEvents(owner, shop.id());
    }

    @Test
    void shopkeeperCanMarkCashPaidAndReceiptReflectsLiveStatus() throws Exception {
        AuthResponse owner = registerUser("payreceipt@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Receipt Payment Shop");
        setPaymentSettings(owner, shop.id(), "receipt@okaxis", "Receipt Payee", true, true);
        DeviceResponse device = registerDevice(owner, shop.id(), "Pay Device");
        CompletedJob completed = completeUpload(owner, shop.id(), 1);

        ClaimResponse claim = claim(owner, completed.jobId(), device.id());
        ReceiptResponse receipt = complete(owner, claim.attemptId(), "Printer A",
                "pay-receipt-complete");
        assertThat(receipt.paymentStatus()).isEqualTo(PaymentStatus.UNPAID);
        assertThat(receipt.amountDueMinor()).isEqualTo(200L);
        assertThat(receipt.upiUri()).contains("pa=receipt%40okaxis").contains("am=2.00");

        submitUpi(completed.trackingToken(), null);
        ReceiptResponse pending = getReceipt(owner, receipt.id());
        assertThat(pending.paymentStatus()).isEqualTo(PaymentStatus.PENDING_VERIFICATION);
        assertThat(pending.paymentMethod()).isEqualTo(PaymentMethod.UPI);

        markPaid(owner, completed.jobId(), new MarkPaidRequest(PaymentMethod.CASH, "Tender 1"));
        ReceiptResponse paid = getReceipt(owner, receipt.id());
        assertThat(paid.paymentStatus()).isEqualTo(PaymentStatus.PAID);
        assertThat(paid.paymentMethod()).isEqualTo(PaymentMethod.CASH);
        assertThat(paid.paymentReference()).isEqualTo("Tender 1");
        assertThat(paid.paidAt()).isNotNull();
    }

    @Test
    void disabledMethodsAreRejectedAndSettingsValidateVpa() throws Exception {
        AuthResponse owner = registerUser("paydisabled@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Disabled Payment Shop");

        mockMvc.perform(patch("/api/v1/shops/{id}/settings", shop.id())
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new UpdateShopSettingsRequest(
                                null, null, null, null, null, null,
                                "not-a-vpa", null, null, null, null))))
                .andExpect(status().isBadRequest());

        setPaymentSettings(owner, shop.id(), "disabled@okaxis", "Disabled Payee", false, false);
        CompletedJob job = completeUpload(owner, shop.id(), 1);
        PublicTrackingResponse tracking = track(job.trackingToken());
        assertThat(tracking.cashEnabled()).isFalse();
        assertThat(tracking.upiEnabled()).isFalse();
        assertThat(tracking.upiId()).isNull();

        mockMvc.perform(post("/api/v1/public/track/{token}/payment/method", job.trackingToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new SelectPaymentMethodRequest(PaymentMethod.CASH))))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/v1/public/track/{token}/payment/upi-intent",
                        job.trackingToken()))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/v1/public/track/{token}/payment/submitted",
                        job.trackingToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new UpiSubmittedRequest("UTR"))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void nonMemberCannotChangePaymentState() throws Exception {
        AuthResponse owner = registerUser("paymember@example.com", Role.SHOPKEEPER);
        ShopResponse shop = createShop(owner, "Payment Member Shop");
        CompletedJob job = completeUpload(owner, shop.id(), 1);
        AuthResponse outsider = registerUser("payoutsider@example.com", Role.SHOPKEEPER);

        mockMvc.perform(post("/api/v1/printing-jobs/{id}/payment/mark-paid", job.jobId())
                        .header("Authorization", bearer(outsider))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new MarkPaidRequest(PaymentMethod.CASH, null))))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/v1/printing-jobs/{id}/payment/reset", job.jobId())
                        .header("Authorization", bearer(outsider)))
                .andExpect(status().isForbidden());
    }

    private void setPaymentSettings(AuthResponse owner, String shopId, String upiId,
                                    String payeeName, boolean acceptsCash, boolean acceptsUpi)
            throws Exception {
        mockMvc.perform(patch("/api/v1/shops/{id}/settings", shopId)
                        .header("Authorization", bearer(owner))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new UpdateShopSettingsRequest(
                                null, null, null, null, null, null,
                                upiId, null, payeeName, acceptsCash, acceptsUpi))))
                .andExpect(status().isOk());
    }

    private PublicTrackingResponse selectMethod(String trackingToken, PaymentMethod method)
            throws Exception {
        MvcResult result = mockMvc.perform(
                        post("/api/v1/public/track/{token}/payment/method", trackingToken)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(json(new SelectPaymentMethodRequest(method))))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                PublicTrackingResponse.class);
    }

    private UpiIntentResponse upiIntent(String trackingToken) throws Exception {
        MvcResult result = mockMvc.perform(
                        post("/api/v1/public/track/{token}/payment/upi-intent", trackingToken))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                UpiIntentResponse.class);
    }

    private PublicTrackingResponse submitUpi(String trackingToken, String reference)
            throws Exception {
        MvcResult result = mockMvc.perform(
                        post("/api/v1/public/track/{token}/payment/submitted", trackingToken)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(json(new UpiSubmittedRequest(reference))))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                PublicTrackingResponse.class);
    }

    private PrintingJobResponse markPaid(AuthResponse owner, String jobId, MarkPaidRequest req)
            throws Exception {
        MvcResult result = mockMvc.perform(
                        post("/api/v1/printing-jobs/{id}/payment/mark-paid", jobId)
                                .header("Authorization", bearer(owner))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(json(req)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                PrintingJobResponse.class);
    }

    private PrintingJobResponse reset(AuthResponse owner, String jobId) throws Exception {
        MvcResult result = mockMvc.perform(
                        post("/api/v1/printing-jobs/{id}/payment/reset", jobId)
                                .header("Authorization", bearer(owner)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                PrintingJobResponse.class);
    }

    private ReceiptResponse getReceipt(AuthResponse owner, String receiptId) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/receipts/{id}", receiptId)
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readValue(result.getResponse().getContentAsString(),
                ReceiptResponse.class);
    }

    private void assertPaymentEvents(AuthResponse owner, String shopId) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/shops/{id}/events", shopId)
                        .header("Authorization", bearer(owner)))
                .andExpect(status().isOk())
                .andReturn();
        ShopEventResponse[] events = objectMapper.readValue(
                result.getResponse().getContentAsString(), ShopEventResponse[].class);
        assertThat(java.util.Arrays.stream(events).map(ShopEventResponse::type))
                .contains(ShopEventType.PAYMENT_UPDATED);
        long markPaidAudits = mongoTemplate.count(Query.query(
                Criteria.where("shopId").is(shopId)
                        .and("eventType").is(AuditEventType.PAYMENT_MARK_PAID)), AuditEvent.class);
        assertThat(markPaidAudits).isGreaterThanOrEqualTo(1);
        long resetAudits = mongoTemplate.count(Query.query(
                Criteria.where("shopId").is(shopId)
                        .and("eventType").is(AuditEventType.PAYMENT_RESET)), AuditEvent.class);
        assertThat(resetAudits).isEqualTo(1);
    }
}
