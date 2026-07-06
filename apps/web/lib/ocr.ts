import Tesseract from "tesseract.js";

export interface OcrResult {
  text: string;
  confidence: number;
}

export async function ocrImage(imagePath: string): Promise<OcrResult> {
  const result = await Tesseract.recognize(imagePath, "chi_sim+eng");
  return {
    text: result.data.text,
    confidence: result.data.confidence,
  };
}

export async function ocrBuffer(buffer: Buffer, _mimeType: string): Promise<OcrResult> {
  const result = await Tesseract.recognize(buffer, "chi_sim+eng");
  return {
    text: result.data.text,
    confidence: result.data.confidence,
  };
}
