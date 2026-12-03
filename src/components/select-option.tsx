"use client";

import { components, type OptionProps } from "react-select";
import { Check } from "lucide-react";
import type { SelectOption } from "@/components/select-styles";

export function CheckedSelectOption(props: OptionProps<SelectOption, false>) {
  return <components.Option {...props}>
    <span className="app-select-option-text">{props.children}</span>
    {props.isSelected && <Check className="app-select-check" aria-hidden="true" />}
  </components.Option>;
}
