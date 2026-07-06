import type { AnalysisPermissions, ToolContext } from "@/types/tools";

const SENSITIVE_APP_PATTERNS = [
  "wechat",
  "weixin",
  "微信",
  "企业微信",
  "slack",
  "teams",
  "telegram",
  "whatsapp",
  "qq",
  "钉钉",
  "dingtalk",
];

export function assertToolPermission(
  context: ToolContext,
  permission: keyof AnalysisPermissions["tools"],
  toolName: string,
) {
  if (!context.permissions.tools[permission]) {
    throw new Error(`${toolName} permission denied by analysis permissions: ${permission}`);
  }
}

export function assertOcrPermission(
  context: ToolContext,
  target: {
    processName?: string | null;
    windowTitle?: string | null;
    appName?: string | null;
  },
) {
  const { ocr } = context.permissions;
  if (!ocr.enabled) {
    throw new Error("OCR permission denied by analysis permissions: ocr.enabled=false");
  }

  const targetText = [target.processName, target.appName, target.windowTitle]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const deniedPattern = ocr.deniedAppPatterns.find((pattern) =>
    targetText.includes(pattern.toLowerCase()),
  );
  if (deniedPattern) {
    throw new Error(`OCR permission denied by deniedAppPatterns: ${deniedPattern}`);
  }

  if (!ocr.allowSensitiveApps) {
    const sensitivePattern = SENSITIVE_APP_PATTERNS.find((pattern) =>
      targetText.includes(pattern.toLowerCase()),
    );
    if (sensitivePattern) {
      throw new Error(`OCR permission denied for sensitive app: ${sensitivePattern}`);
    }
  }
}
