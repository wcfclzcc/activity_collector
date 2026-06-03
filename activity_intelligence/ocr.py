"""PaddleOCR 引擎封装。"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from PIL import Image

logger = logging.getLogger("activity_intelligence.ocr")


class OCREngine:
    """PaddleOCR 单例引擎。"""

    _instance: OCREngine | None = None
    _ocr: Any = None

    def __new__(cls) -> OCREngine:
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    def init_engine(self) -> None:
        """初始化 PaddleOCR 引擎（仅首次调用时加载模型）。"""
        if self._ocr is not None:
            return
        try:
            from paddleocr import PaddleOCR
            self._ocr = PaddleOCR(use_angle_cls=True, lang="ch", show_log=False)
            logger.info("PaddleOCR engine initialized")
        except ImportError:
            logger.warning("PaddleOCR not installed, OCR will be unavailable")
            self._ocr = False
        except Exception as exc:
            logger.exception("Failed to initialize PaddleOCR")
            self._ocr = False

    def ocr_image(self, image: Image.Image) -> list[dict[str, Any]]:
        """对 PIL.Image 做 OCR，返回结构化结果。"""
        self.init_engine()
        if not self._ocr:
            return []
        try:
            import numpy as np
            result = self._ocr.ocr(np.array(image))
            if not result or not result[0]:
                return []
            items: list[dict[str, Any]] = []
            for line in result[0]:
                text = str(line[1][0]) if line[1] else ""
                confidence = float(line[1][1]) if line[1] else 0.0
                if text.strip():
                    items.append({"text": text, "confidence": confidence})
            return items
        except Exception as exc:
            logger.exception("OCR failed")
            return [{"text": "", "confidence": 0.0, "error": str(exc)}]

    def ocr_file(self, file_path: str | Path) -> list[dict[str, Any]]:
        """对文件路径做 OCR。"""
        try:
            image = Image.open(file_path)
            return self.ocr_image(image)
        except Exception as exc:
            logger.exception("Failed to open image: %s", file_path)
            return [{"text": "", "confidence": 0.0, "error": str(exc)}]


__all__ = ["OCREngine"]
