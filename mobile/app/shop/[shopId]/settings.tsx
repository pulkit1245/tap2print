import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Switch, Text, View } from "react-native";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import {
  Button,
  Card,
  LabeledInput,
  Muted,
  Notice,
  Row,
  Screen,
  Subtitle,
  Title
} from "@/components/ui";
import { useShopContext } from "@/shop/ShopContext";
import { colors, type } from "@/theme";

export default function SettingsScreen() {
  const { shopId = "" } = useLocalSearchParams<{ shopId: string }>();
  const { shop } = useShopContext();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const settings = shop.settings;
  const isOwner = shop.members.some(
    (member) =>
      member.userId === user?.id &&
      member.role === "OWNER" &&
      member.status === "ACTIVE"
  );

  const [paperSizes, setPaperSizes] = useState(settings.supportedPaperSizes.join(", "));
  const [bw, setBw] = useState(String(settings.pricePerPageBwMinor));
  const [color, setColor] = useState(String(settings.pricePerPageColorMinor));
  const [duplex, setDuplex] = useState(String(settings.duplexDiscountPercent));
  const [maxFile, setMaxFile] = useState(String(settings.maxFileSizeMb));
  const [maxPages, setMaxPages] = useState(String(settings.maxPagesPerJob));
  const [upi, setUpi] = useState(settings.upiId ?? "");
  const [upiPayeeName, setUpiPayeeName] = useState(settings.upiPayeeName ?? "");
  const [acceptsCash, setAcceptsCash] = useState(settings.acceptsCash ?? true);
  const [acceptsUpi, setAcceptsUpi] = useState(settings.acceptsUpi ?? true);
  const [deleteLocal, setDeleteLocal] = useState(settings.deleteLocalAfterPrint);

  const update = useMutation({
    mutationFn: () =>
      api.shops.updateSettings(shopId, {
        supportedPaperSizes: paperSizes
          .split(",")
          .map((value) => value.trim())
          .filter((value) => value.length > 0),
        pricePerPageBwMinor: Number(bw),
        pricePerPageColorMinor: Number(color),
        duplexDiscountPercent: Number(duplex),
        maxFileSizeMb: Number(maxFile),
        maxPagesPerJob: Number(maxPages),
        upiId: upi.trim(),
        upiPayeeName: upiPayeeName.trim(),
        acceptsCash,
        acceptsUpi,
        deleteLocalAfterPrint: deleteLocal
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["shop", shopId] });
    }
  });

  return (
    <Screen>
      <View>
        <Title>Shop settings</Title>
        <Subtitle>
          {isOwner
            ? "Owner controls. Prices are stored as integer paise."
            : "Only the shop owner can change settings."}
        </Subtitle>
      </View>
      {update.isSuccess ? <Notice tone="success">Settings saved.</Notice> : null}
      {update.isError ? <Notice tone="error">Could not save settings.</Notice> : null}

      <Card>
        <Text style={styles.section}>Rates</Text>
        <LabeledInput
          label="B&W price per page (paise)"
          value={bw}
          onChangeText={setBw}
          keyboardType="number-pad"
          editable={isOwner}
        />
        <LabeledInput
          label="Colour price per page (paise)"
          value={color}
          onChangeText={setColor}
          keyboardType="number-pad"
          editable={isOwner}
        />
        <LabeledInput
          label="Duplex discount (%)"
          value={duplex}
          onChangeText={setDuplex}
          keyboardType="number-pad"
          editable={isOwner}
        />
      </Card>

      <Card>
        <Text style={styles.section}>Limits</Text>
        <LabeledInput
          label="Max file size (MB)"
          value={maxFile}
          onChangeText={setMaxFile}
          keyboardType="number-pad"
          editable={isOwner}
        />
        <LabeledInput
          label="Max pages per job"
          value={maxPages}
          onChangeText={setMaxPages}
          keyboardType="number-pad"
          editable={isOwner}
        />
        <LabeledInput
          label="Supported paper sizes"
          value={paperSizes}
          onChangeText={setPaperSizes}
          hint="Comma separated, for example A4, A3, Letter."
          editable={isOwner}
        />
      </Card>

      <Card>
        <Text style={styles.section}>Payments</Text>
        <LabeledInput
          label="UPI ID"
          value={upi}
          onChangeText={setUpi}
          autoCapitalize="none"
          editable={isOwner}
          hint="Used to build the payment QR and UPI links. Optional."
        />
        <LabeledInput
          label="UPI payee name"
          value={upiPayeeName}
          onChangeText={setUpiPayeeName}
          editable={isOwner}
          maxLength={120}
          hint="Shown in UPI apps. Defaults to the shop name."
        />
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={styles.section}>Accept cash</Text>
            <Muted>Customers can pay cash at the counter.</Muted>
          </View>
          <Switch value={acceptsCash} onValueChange={setAcceptsCash} disabled={!isOwner} />
        </Row>
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={styles.section}>Accept UPI</Text>
            <Muted>Customers can pay with any UPI app when a UPI ID is set.</Muted>
          </View>
          <Switch value={acceptsUpi} onValueChange={setAcceptsUpi} disabled={!isOwner} />
        </Row>
      </Card>

      <Card>
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={styles.section}>Purge after print</Text>
            <Muted>
              Delete the encrypted local copy as soon as a print is confirmed
              (deleteLocalAfterPrint).
            </Muted>
          </View>
          <Switch value={deleteLocal} onValueChange={setDeleteLocal} disabled={!isOwner} />
        </Row>
      </Card>

      <Button
        title="Save settings"
        onPress={() => update.mutate()}
        loading={update.isPending}
        disabled={!isOwner}
      />
    </Screen>
  );
}

const styles = { section: { color: colors.text, fontSize: type.h3, fontWeight: "800" } } as const;
