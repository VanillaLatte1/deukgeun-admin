"use client";

import { useMemo, useState } from "react";
import Select from "react-select";

import { selectStyles, type SelectOption } from "@/components/select-styles";
import { CheckedSelectOption } from "@/components/select-option";

type FormSelectFieldProps = {
  label: string;
  name: string;
  options: SelectOption[];
  defaultValue?: string;
  placeholder?: string;
  isSearchable?: boolean;
  isClearable?: boolean;
  onValueChange?: (value: string) => void;
  submitValue?: boolean;
};

export function FormSelectField({
  label,
  name,
  options,
  defaultValue,
  placeholder = "선택",
  isSearchable = false,
  isClearable = false,
  onValueChange,
  submitValue = true,
}: FormSelectFieldProps) {
  const defaultOption = useMemo(
    () => options.find((option) => option.value === defaultValue) ?? null,
    [defaultValue, options],
  );
  const [selected, setSelected] = useState<SelectOption | null>(defaultOption);

  return (
    <label>
      {label}
      <Select
        instanceId={`form-select-${name}`}
        inputId={`form-select-${name}-input`}
        classNamePrefix="form-select"
        options={options}
        value={selected}
        onChange={(option) => {
          setSelected(option);
          onValueChange?.(option?.value ?? "");
        }}
        placeholder={placeholder}
        noOptionsMessage={() => "검색 결과 없음"}
        isSearchable={isSearchable}
        isClearable={isClearable}
        styles={selectStyles}
        components={{ Option: CheckedSelectOption }}
        menuPlacement="auto"
      />
      {submitValue && <input type="hidden" name={name} value={selected?.value ?? ""} />}
    </label>
  );
}
