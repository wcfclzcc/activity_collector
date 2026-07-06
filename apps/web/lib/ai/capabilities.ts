import { createTools } from "@/lib/tools";
import type { ToolContext } from "@/types/tools";

export interface CapabilityDescriptor {
  name: string;
  description: string;
  requiredInputs: string[];
  optionalInputs: string[];
}

function getRequiredInputs(required: unknown): string[] {
  return Array.isArray(required)
    ? required.filter((item): item is string => typeof item === "string")
    : [];
}

export function getCapabilityDescriptors(context: ToolContext): CapabilityDescriptor[] {
  const { tools } = createTools(context);
  return Object.values(tools).map((schema) => {
    const requiredInputs = getRequiredInputs(schema.parameters.required);
    const allInputs = Object.keys(schema.parameters.properties ?? {});
    return {
      name: schema.name,
      description: schema.description,
      requiredInputs,
      optionalInputs: allInputs.filter((input) => !requiredInputs.includes(input)),
    };
  });
}

export function getAllowedCapabilityNames(context: ToolContext): string[] {
  return getCapabilityDescriptors(context).map((capability) => capability.name);
}
