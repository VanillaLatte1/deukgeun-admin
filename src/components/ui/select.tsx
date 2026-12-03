"use client";

import { Children, Fragment, isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import { Select as SelectPrimitive } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

type Option = { value: string; label: ReactNode; disabled?: boolean };
type OptionProps = { value?: string | number; children?: ReactNode; disabled?: boolean };

function optionText(children: ReactNode): string {
  return Children.toArray(children).map(child => isValidElement<OptionProps>(child)
    ? optionText(child.props.children) : String(child)).join("");
}

function collectOptions(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement<OptionProps>(child)) return [];
    if (child.type === Fragment) return collectOptions(child.props.children);
    if (child.type !== "option") return [];
    return [{value: String(child.props.value ?? optionText(child.props.children)), label: child.props.children, disabled: child.props.disabled}];
  });
}

type SelectProps = {
  children: ReactNode;
  name?: string;
  id?: string;
  value?: string | number;
  defaultValue?: string | number;
  onValueChange?: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
};

// Keeps native option declarations and form values, with one keyboard-accessible popup.
export function Select({children, name, id, value, defaultValue, onValueChange, required, disabled, className, ...aria}: SelectProps) {
  const options = collectOptions(children);
  const initialValue = defaultValue == null ? options.find(option => !option.disabled)?.value ?? "" : String(defaultValue);
  const [internalValue, setInternalValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);
  const controlled = value !== undefined;
  const selected = controlled ? String(value) : internalValue;

  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form || controlled) return;
    const reset = (event: Event) => queueMicrotask(() => {
      if (!event.defaultPrevented) setInternalValue(initialValue);
    });
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [controlled, initialValue]);

  return <SelectPrimitive.Root name={name} inputRef={inputRef} value={selected} items={options}
    required={required} disabled={disabled} modal={false}
    onValueChange={next => {
      const nextValue = next ?? "";
      if (!controlled) setInternalValue(nextValue);
      onValueChange?.(nextValue);
    }}>
    <SelectPrimitive.Trigger id={id} className={cn("app-select-trigger", className)} {...aria}>
      <SelectPrimitive.Value className="app-select-value" />
      <SelectPrimitive.Icon><ChevronDown aria-hidden="true" /></SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
    <SelectPrimitive.Portal>
      <SelectPrimitive.Positioner className="app-select-positioner" align="start" sideOffset={8} collisionPadding={12} alignItemWithTrigger={false}>
        <SelectPrimitive.Popup className="app-select-popup">
          <SelectPrimitive.List className="app-select-list">
            {options.map(option => <SelectPrimitive.Item key={option.value} value={option.value} disabled={option.disabled} label={optionText(option.label)} className="app-select-option">
              <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
              <SelectPrimitive.ItemIndicator><Check aria-hidden="true" /></SelectPrimitive.ItemIndicator>
            </SelectPrimitive.Item>)}
          </SelectPrimitive.List>
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  </SelectPrimitive.Root>;
}
