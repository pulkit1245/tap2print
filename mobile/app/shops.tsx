import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  Button,
  Card,
  EmptyState,
  ErrorView,
  LabeledInput,
  Loading,
  Muted,
  Notice,
  Row,
  Screen,
  Subtitle,
  Title
} from "@/components/ui";
import { spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";

export default function ShopsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { status, user, logout } = useAuth();
  const { colors } = useTheme();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");

  const shops = useQuery({
    queryKey: ["shops", "mine"],
    queryFn: () => api.shops.mine(),
    enabled: status === "authenticated"
  });

  const create = useMutation({
    mutationFn: () =>
      api.shops.create({
        name: name.trim(),
        ...(address.trim() ? { address: address.trim() } : {}),
        ...(phone.trim() ? { phone: phone.trim() } : {})
      }),
    onSuccess: (shop) => {
      setName("");
      setAddress("");
      setPhone("");
      void queryClient.invalidateQueries({ queryKey: ["shops", "mine"] });
      router.push({ pathname: "/shop/[shopId]/queue", params: { shopId: shop.id } });
    }
  });

  if (status === "loading") {
    return (
      <Screen>
        <Loading label="Restoring session…" />
      </Screen>
    );
  }
  if (status !== "authenticated") {
    return <Redirect href="/login" />;
  }

  return (
    <Screen>
      <Row>
        <View style={{ flex: 1 }}>
          <Title>Your shops</Title>
          <Subtitle>{user?.displayName} · {user?.email}</Subtitle>
        </View>
        <View style={styles.headerActions}>
          <ThemeToggle />
          <Button title="Sign out" variant="ghost" small onPress={() => void logout()} />
        </View>
      </Row>

      {shops.isPending ? <Loading label="Loading shops…" /> : null}
      {shops.isError ? (
        <ErrorView message="Could not load your shops." onRetry={() => void shops.refetch()} />
      ) : null}
      {shops.isSuccess && shops.data.content.length === 0 ? (
        <EmptyState
          title="No shop yet"
          body="Create the print shop this device will manage."
        />
      ) : null}

      {shops.data?.content.map((shop) => (
        <Pressable
          key={shop.id}
          accessibilityRole="button"
          onPress={() =>
            router.push({ pathname: "/shop/[shopId]/queue", params: { shopId: shop.id } })
          }
        >
          <Card>
            <Text style={[styles.shopName, { color: colors.text }]}>{shop.name}</Text>
            <Muted>{shop.address ?? "No address set"}</Muted>
            <Muted>
              {shop.settings.supportedPaperSizes.join(", ")} ·{" "}
              {shop.settings.deleteLocalAfterPrint
                ? "Purges local copy after print"
                : "Keeps local copy until expiry"}
            </Muted>
          </Card>
        </Pressable>
      ))}

      <Card>
        <Text style={[styles.shopName, { color: colors.text }]}>Create a shop</Text>
        <LabeledInput label="Shop name" value={name} onChangeText={setName} />
        <LabeledInput label="Address (optional)" value={address} onChangeText={setAddress} />
        <LabeledInput
          label="Phone (optional)"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
        />
        {create.isError ? <Notice tone="error">Could not create the shop.</Notice> : null}
        <Button
          title="Create shop"
          onPress={() => create.mutate()}
          loading={create.isPending}
          disabled={name.trim().length === 0}
        />
      </Card>

      <Button title="Back" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerActions: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  shopName: { fontSize: type.h3, fontWeight: "700" }
});
