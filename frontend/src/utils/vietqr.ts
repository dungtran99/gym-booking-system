import QRCode from "qrcode";

export const BANK_PAYMENT_CONFIG = {
  bankName: "MB Bank (Ngân hàng Quân Đội)",
  bankBin: "970422",
  accountNo: "0901000001",
  accountName: "GYM UTT NHOM 11",
} as const;

export function buildPaymentTransferNote(paymentId: number): string {
  return `GYMUTT GD${paymentId}`;
}

function tlv(tag: string, value: string): string {
  return `${tag}${String(value.length).padStart(2, "0")}${value}`;
}

function crc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function buildVietQrPayload(
  amount: number,
  transferNote: string
): string {
  const safeAmount = Math.max(0, Math.round(amount));
  const safeNote = transferNote
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .trim()
    .slice(0, 25);

  const beneficiary =
    tlv("00", BANK_PAYMENT_CONFIG.bankBin) +
    tlv("01", BANK_PAYMENT_CONFIG.accountNo);

  const merchantAccountInfo =
    tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");

  const additionalData = safeNote ? tlv("08", safeNote) : "";

  const payloadWithoutCrc =
    tlv("00", "01") +
    tlv("01", "12") +
    tlv("38", merchantAccountInfo) +
    tlv("53", "704") +
    (safeAmount > 0 ? tlv("54", String(safeAmount)) : "") +
    tlv("58", "VN") +
    (additionalData ? tlv("62", additionalData) : "") +
    "6304";

  return payloadWithoutCrc + crc16Ccitt(payloadWithoutCrc);
}

export async function generateVietQrDataUrl(
  amount: number,
  transferNote: string
): Promise<string> {
  const payload = buildVietQrPayload(amount, transferNote);
  return QRCode.toDataURL(payload, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });
}
