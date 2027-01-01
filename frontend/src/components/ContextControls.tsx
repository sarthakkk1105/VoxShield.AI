import { Info } from "lucide-react";
import type { CallContext } from "@/lib/api";

export default function ContextControls({
  value,
  onChange,
  disabled = false,
}: {
  value: CallContext;
  onChange: (c: CallContext) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="fieldset-ctx" disabled={disabled}>
      <legend className="row" style={{ gap: 5 }}>
        <span>Call context</span>
        <span
          className="info-tip"
          tabIndex={0}
          aria-label="Context lowers risk alert thresholds when a caller asks for sensitive actions or applies urgency."
        >
          <Info size={11} strokeWidth={1.75} aria-hidden="true" />
          <span className="info-tip-bubble">
            Adjusts risk thresholds dynamically via T_j − β · r_ctx. Can be changed mid-call.
          </span>
        </span>
      </legend>

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={value.known_caller}
          onChange={(e) => onChange({ ...value, known_caller: e.target.checked })}
        />
        <span>Caller number is known</span>
      </label>

      <label className="field">
        <span className="field-label">Request type</span>
        <select
          className="select"
          value={value.request}
          onChange={(e) => onChange({ ...value, request: e.target.value as CallContext["request"] })}
        >
          <option value="none">None</option>
          <option value="info">Personal information</option>
          <option value="otp">OTP / password</option>
          <option value="money">Money transfer</option>
        </select>
      </label>

      <label className="field">
        <span className="field-label">Urgency level</span>
        <select
          className="select"
          value={value.urgency}
          onChange={(e) => onChange({ ...value, urgency: e.target.value as CallContext["urgency"] })}
        >
          <option value="low">Normal</option>
          <option value="high">Urgent / high pressure</option>
        </select>
      </label>
    </fieldset>
  );
}
