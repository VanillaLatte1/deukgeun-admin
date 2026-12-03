import { type StylesConfig } from "react-select";

export type SelectOption = {
  value: string;
  label: string;
  isDisabled?: boolean;
};

export const selectStyles: StylesConfig<SelectOption, false> = {
  control: (base, state) => ({
    ...base,
    minHeight: "var(--control-height)",
    borderRadius: "var(--control-radius)",
    borderColor: state.isFocused ? "var(--hm-input-border)" : "var(--control-border)",
    outline: state.isFocused ? "3px solid var(--hm-focus)" : "none",
    outlineOffset: 2,
    boxShadow: "none",
    backgroundColor: state.isDisabled ? "var(--hm-surface-muted)" : "var(--hm-surface)",
    fontSize: "var(--control-font-size)",
    fontWeight: 600,
    ":hover": {
      borderColor: "var(--hm-input-border)",
      backgroundColor: "var(--hm-pale)",
    },
  }),
  valueContainer: (base) => ({
    ...base,
    padding: "0 12px",
  }),
  placeholder: (base) => ({
    ...base,
    color: "var(--hm-secondary)",
    fontWeight: 400,
  }),
  singleValue: (base) => ({
    ...base,
    color: "var(--hm-ink)",
    fontWeight: 600,
  }),
  menu: (base) => ({
    ...base,
    border: "1px solid var(--control-border)",
    borderRadius: "var(--control-popup-radius)",
    overflow: "hidden",
    boxShadow: "var(--control-popup-shadow)",
    padding: 8,
    zIndex: 10010,
  }),
  menuList: (base) => ({
    ...base,
    padding: 0,
    maxHeight: 320,
    display: "grid",
    gap: 4,
  }),
  option: (base, state) => ({
    ...base,
    display: "flex",
    alignItems: "center",
    gap: 12,
    minHeight: 40,
    padding: "8px 12px",
    border: `1px solid ${state.isSelected ? "var(--control-border)" : "transparent"}`,
    borderRadius: "var(--control-radius)",
    fontSize: "var(--control-font-size)",
    fontWeight: 600,
    color: state.isDisabled ? "#97a39b" : "var(--hm-ink)",
    backgroundColor: state.isFocused ? "var(--hm-pale)" : state.isSelected ? "var(--hm-surface-muted)" : "var(--hm-surface)",
    ":active": { backgroundColor: "var(--hm-pale)" },
    cursor: state.isDisabled ? "not-allowed" : "pointer",
  }),
  indicatorSeparator: () => ({
    display: "none",
  }),
  dropdownIndicator: (base) => ({
    ...base,
    color: "var(--hm-secondary)",
    paddingRight: 10,
  }),
  menuPortal: (base) => ({
    ...base,
    zIndex: 10010,
  }),
};

