import { useId, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import "./controls.css";

type Action = ComponentProps<"button"> & {
    variant?: "primary" | "secondary" | "danger" | "text";
    busy?: boolean;
};
export function Button({
    variant = "primary",
    busy = false,
    disabled,
    children,
    className = "",
    type = "button",
    ...props
}: Action) {
    return (
        <button
            {...props}
            type={type}
            className={"ui-action " + className}
            data-variant={variant}
            disabled={disabled || busy}
            aria-busy={busy}
        >
            {busy ? "Saving…" : children}
        </button>
    );
}
export function IconButton({ label, ...props }: Action & { label: string }) {
    return <Button variant="secondary" {...props} aria-label={label} title={label} />;
}
export function TextLink(props: ComponentProps<typeof Link>) {
    return <Link {...props} className={"ui-link " + (props.className ?? "")} />;
}

type Info = { label: string; hint?: string; error?: string };
function useField({ label, hint, error }: Info) {
    const id = useId();
    return {
        label: <label htmlFor={id}>{label}</label>,
        attrs: {
            id,
            "aria-invalid": !!error,
            "aria-describedby": error || hint ? id + "-help" : undefined,
        },
        help: (
            <small id={id + "-help"} role={error ? "alert" : undefined}>
                {error || hint}
            </small>
        ),
    };
}
type Input = Info & Omit<ComponentProps<"input">, "id">;
export function Field({ label, hint, error, ...props }: Input) {
    const f = useField({ label, hint, error });
    return (
        <div className="ui-field">
            {f.label}
            <input {...props} {...f.attrs} />
            {f.help}
        </div>
    );
}
export function DateField(props: Input) {
    return <Field {...props} type="date" />;
}
export function MoneyInput(props: Input) {
    return <Field {...props} type="text" inputMode="decimal" />;
}
export function Select({
    label,
    hint,
    error,
    ...props
}: Info & Omit<ComponentProps<"select">, "id">) {
    const f = useField({ label, hint, error });
    return (
        <div className="ui-field">
            {f.label}
            <select {...props} {...f.attrs} />
            {f.help}
        </div>
    );
}
export function Segments({
    label,
    options,
    value,
    onChange,
    disabled,
}: {
    label: string;
    options: readonly string[];
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
}) {
    const name = useId();
    return (
        <fieldset disabled={disabled} className="ui-field">
            <legend>{label}</legend>
            <div className="ui-segments">
                {options.map((option) => (
                    <label key={option}>
                        <input
                            type="radio"
                            className="sr-only"
                            checked={value === option}
                            name={name}
                            value={option}
                            onChange={() => onChange(option)}
                        />
                        {option}
                    </label>
                ))}
            </div>
        </fieldset>
    );
}
export function Switch({
    label,
    ...props
}: ComponentProps<"input"> & { label: ReactNode }) {
    return (
        <label className="ui-switch">
            <input {...props} type="checkbox" role="switch" />
            {label}
        </label>
    );
}
