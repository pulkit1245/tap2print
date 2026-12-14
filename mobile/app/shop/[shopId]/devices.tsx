import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import {
  Button,
  Card,
  EmptyState,
  ErrorView,
  Loading,
  ModalSheet,
  Muted,
  Notice,
  Row,
  Screen,
  Subtitle,
  Title
} from "@/components/ui";
import { forgetDeviceId } from "@/lib/device";
import { formatDateTime } from "@/lib/format";
import { useShopContext } from "@/shop/ShopContext";
import { colors, spacing, type } from "@/theme";

export default function DevicesScreen() {
  const { shopId = "" } = useLocalSearchParams<{ shopId: string }>();
  const { shop, device } = useShopContext();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const isOwner = shop.members.some(
    (member) =>
      member.userId === user?.id &&
      member.role === "OWNER" &&
      member.status === "ACTIVE"
  );

  const devices = useQuery({
    queryKey: ["devices", shopId],
    queryFn: () => api.devices.list(shopId),
    refetchInterval: 60_000
  });

  const revoke = useMutation({
    mutationFn: (id: string) => api.devices.revoke(shopId, id),
    onSuccess: async (_data, id) => {
      setRevokeId(null);
      if (id === device?.id) {
        await forgetDeviceId(shopId);
        void queryClient.invalidateQueries({ queryKey: ["device", shopId] });
      }
      void queryClient.invalidateQueries({ queryKey: ["devices", shopId] });
    }
  });

  return (
    <Screen>
      <View>
        <Title>Devices</Title>
        <Subtitle>
          Registered shop devices. Revoking is a soft delete; a revoked device
          cannot claim or complete jobs.
        </Subtitle>
      </View>
      {!isOwner ? <Notice tone="info">Only the shop owner can revoke devices.</Notice> : null}
      {revoke.isError ? <Notice tone="error">Could not revoke the device.</Notice> : null}
      {devices.isPending ? <Loading /> : null}
      {devices.isError ? (
        <ErrorView message="Could not load devices." onRetry={() => void devices.refetch()} />
      ) : null}
      {devices.isSuccess && devices.data.content.length === 0 ? (
        <EmptyState title="No devices" />
      ) : null}
      {devices.data?.content.map((item) => (
        <Card key={item.id}>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={styles.deviceName}>
                {item.name}
                {item.id === device?.id ? "  (this device)" : ""}
              </Text>
              <Muted>Platform: {item.platform}</Muted>
              <Muted>Last seen: {formatDateTime(item.lastSeenAt)}</Muted>
              {item.revokedAt ? <Text style={styles.revoked}>Revoked</Text> : null}
            </View>
            {isOwner && !item.revokedAt ? (
              <Button
                title="Revoke"
                variant="danger"
                small
                onPress={() => setRevokeId(item.id)}
              />
            ) : null}
          </Row>
        </Card>
      ))}

      <ModalSheet
        visible={revokeId !== null}
        title="Revoke this device?"
        onClose={() => setRevokeId(null)}
        footer={
          <Row>
            <Button
              title="Keep"
              variant="secondary"
              onPress={() => setRevokeId(null)}
              style={{ flex: 1 }}
            />
            <Button
              title="Revoke"
              variant="danger"
              onPress={() => {
                if (revokeId) revoke.mutate(revokeId);
              }}
              loading={revoke.isPending}
              style={{ flex: 1 }}
            />
          </Row>
        }
      >
        <Muted>
          The device loses access immediately. Any job it is printing must be
          re-claimed by another device after the lease expires.
        </Muted>
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  deviceName: { color: colors.text, fontSize: type.body, fontWeight: "800" },
  revoked: { color: colors.danger, fontSize: type.small, fontWeight: "700" }
});
