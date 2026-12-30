/**
 * The questions about a binding, in the round each belongs to. Most bindings
 * need none, since the type of a value can be read where it stands.
 */

import { isCustomElement } from "./attributes.ts";
import { propertyText } from "./elements.ts";
import { literalText } from "./literals.ts";
import type { Answer } from "./questions.ts";
import { isWhole, type TemplateAttribute, type TemplateBinding } from "./template-model.ts";
import type { TypedFile } from "./typed-file.ts";

/** A binding to check. The type of a value is read where it stands unless it is asked for here. */
export interface AskedBinding {
  binding: TemplateBinding;
  /** The value of a property binding, as assigned to the property. */
  property: Answer | null;
  /** The value with its literals kept, for a directive made on the spot. */
  directive: Answer | null;
}

/** Asks what an attribute of a custom element needs to be known exactly. */
export function askBinding(
  { ask }: TypedFile,
  binding: TemplateBinding,
  source: string,
): AskedBinding {
  const { template, kind, attribute, expression } = binding;
  const isConverted =
    kind === "ATTRIBUTE" && attribute !== null && isCustomElement(attribute.element);
  const value = isConverted ? literalText(source, expression) : null;
  return {
    binding,
    property: null,
    directive: value === null ? null : ask({ template, value, binding }),
  };
}

/** Asks about a property binding as the assignment it is. */
export function askProperty(
  { ask, bindingText }: TypedFile,
  { element, name }: TemplateAttribute,
  binding: TemplateBinding,
  source: string,
): AskedBinding {
  const { template, expression } = binding;
  const target = propertyText(element, name);
  const literals = literalText(source, expression);
  return {
    binding,
    property: ask({ template, value: bindingText(binding), binding, target }),
    directive: literals === null ? null : ask({ template, value: literals, binding }),
  };
}

/** Whether a binding can be checked at all. Records why not. */
export function isCheckable({ addGap }: TypedFile, binding: TemplateBinding): boolean {
  const { kind, attribute, expression } = binding;
  if (attribute === null) {
    return kind === "CHILD";
  }
  if (kind !== "ELEMENT" && kind !== "ATTRIBUTE" && !isWhole(attribute)) {
    addGap(expression.range, "it is only a part of the value");
    return false;
  }
  return true;
}
