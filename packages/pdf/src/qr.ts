import QRCode from "qrcode";

/** QR code for the verify URL, as an SVG string with no margin (the layout adds its own). */
export function qrSvg(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
    color: { dark: "#191919", light: "#ffffff" },
  });
}
