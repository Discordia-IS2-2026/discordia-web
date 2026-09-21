interface PasswordRequirementProps {
  met: boolean;
  label: string;
}

function PasswordRequirement({ met, label }: PasswordRequirementProps) {
  return (
    <span className="password-requirement" data-met={met}>
      <span className="password-requirement-dot" aria-hidden="true" />
      {label}
    </span>
  );
}

interface PasswordRequirementsProps {
  password: string;
}

export function PasswordRequirements({ password }: PasswordRequirementsProps) {
  const checks = {
    length: password.length >= 8,
    case: /[A-Z]/.test(password) && /[a-z]/.test(password),
    number: /[0-9]/.test(password),
  };

  return (
    <div className="password-requirements">
      <PasswordRequirement label="8+ caracteres" met={checks.length} />
      <PasswordRequirement label="Mayuscula y minuscula" met={checks.case} />
      <PasswordRequirement label="Un numero" met={checks.number} />
    </div>
  );
}
