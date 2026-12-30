/**
 * Checking the attributes of custom elements as what Lit sets: the text, as
 * the property's converter returns it, assigned to the property.
 *
 * What passes at once by the types at hand is done in the first round. The
 * rest is asked as an assignment, for TypeScript to answer in a second one.
 */

import { attributeText, type RenderedBindings } from "./attribute-text.ts";
import { attributeOf, isCustomElement } from "./attributes.ts";
import { type CheckedAttribute, convert, textMismatch } from "./converted.ts";
import { conversionOf } from "./converters.ts";
import { type FileTypes, propertyText } from "./elements.ts";
import type { Mismatch } from "./mismatches.ts";
import { answerMismatch, isTaken } from "./property-fit.ts";
import type { TemplateAttribute } from "./template-model.ts";
import type { TypedFile } from "./typed-file.ts";

/** Reports what is wrong with an attribute. */
export type ReportAttribute = (attribute: TemplateAttribute, mismatch: Mismatch) => void;

/** Checks the text of one attribute, now or once TypeScript has answered. */
function checkAttribute(
  file: TypedFile,
  types: FileTypes,
  checked: CheckedAttribute,
  report: ReportAttribute,
): void {
  const { attribute, property, text } = checked;
  const conversion = conversionOf(types, property);
  if (conversion.kind === "UNKNOWN") {
    file.addGap(attribute.range, conversion.reason);
    return;
  }
  const mismatch = textMismatch(checked, conversion);
  if (mismatch !== null) {
    report(attribute, mismatch);
    return;
  }
  const converted = convert(text, conversion);
  const known = converted?.read?.(types) ?? null;
  if (converted === null || (known !== null && isTaken(types, checked, known))) {
    return;
  }
  const { element } = attribute;
  const answer = file.ask({
    template: element.template,
    target: propertyText(element, property.name),
    value: converted.value,
  });
  file.afterAnswers((live) => {
    const found = answerMismatch(file, live, checked, { ...converted, answer });
    if (found !== null) {
      report(attribute, found);
    }
  });
}

/**
 * Checks every attribute that sets a property of a custom element, static ones
 * included. Called in the report step, with what each binding renders.
 */
export function checkConversions(
  file: TypedFile,
  types: FileTypes,
  rendered: RenderedBindings,
  report: ReportAttribute,
): void {
  const attributes = file.templates
    .flatMap(({ elements }) => elements)
    .filter((element) => isCustomElement(element))
    .flatMap((element) => element.attributes)
    .filter(({ kind }) => kind === "ATTRIBUTE" || kind === "BOOLEAN_ATTRIBUTE");
  for (const attribute of attributes) {
    const match = attributeOf(types, attribute.element, attribute.name);
    if (match.kind === "UNKNOWN") {
      file.addGap(attribute.nameRange, match.reason);
    } else if (match.kind === "DOCUMENTED" && match.propertyName !== null) {
      file.addGap(attribute.nameRange, "no source shows how its text is converted");
    } else if (match.kind === "PROPERTY") {
      const text = attributeText(types, attribute, rendered);
      if (text !== null) {
        checkAttribute(file, types, { attribute, property: match.property, text }, report);
      }
    }
  }
}
