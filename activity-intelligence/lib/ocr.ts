import Tesseract from "tesseract.js";

export interface OcrResult {
  text: string;
  confidence: number;
}

export async function ocrImage(imagePath: string): Promise<OcrResult> {
  try {
    const result = await Tesseract.recognize(imagePath, "chi_sim+eng", {
      logger: (m) => {
        if (m.status === "recognizing text") {
          // Progress logging
        }
      },
    });

    return {
      text: result.data.text,
      confidence: result.data.confidence,
    };
  } catch (error) {
    console.error("OCR failed:", error);
    return {
      text: "",
      confidence: 0,
    };
  }
}

export async function ocrBuffer(buffer: Buffer, mimeType: string): Promise<OcrResult> {
  try {
    const result = await Tesseract.recognize(buffer, "chi_sim+eng", {
      logger: (m) => {
        if (m.status === "recognizing text") {
          // Progress logging
        }
      },
    });

    return {
      text: result.data.text,
      confidence: result.data.confidence,
    };
  } catch (error) {
    console.error("OCR failed:", error);
    return {
      text: "",
      confidence: 0,
    };
  }
}
