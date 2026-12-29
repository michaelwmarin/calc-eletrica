from pydantic import BaseModel, ConfigDict, EmailStr, Field, StrictBool, computed_field, field_validator, model_validator


def clean_text(value: str, min_len: int, max_len: int, label: str) -> str:
    cleaned = value.strip()
    if any(ord(ch) < 32 for ch in cleaned):
        raise ValueError(f"{label} contém caracteres de controle inválidos.")
    if len(cleaned) < min_len:
        raise ValueError(f"{label} deve ter pelo menos {min_len} caracteres.")
    if len(cleaned) > max_len:
        raise ValueError(f"{label} deve ter no máximo {max_len} caracteres.")
    return cleaned


def check_new_password(value: str, label: str) -> str:
    if not value.strip():
        raise ValueError(f"{label} não pode ser composta apenas por espaços.")
    return value


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nome: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    # Omitido conta como recusa e recebe a mesma mensagem
    accepted_terms: StrictBool = Field(default=False, validate_default=True)

    @field_validator("accepted_terms")
    @classmethod
    def require_terms(cls, value: bool) -> bool:
        if not value:
            raise ValueError("Para criar a conta, é preciso concordar com os Termos de Uso.")
        return value

    @field_validator("nome")
    @classmethod
    def clean_nome(cls, value: str) -> str:
        return clean_text(value, 2, 120, "Nome")

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        return check_new_password(value, "A senha")


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr


class ResetPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(max_length=256)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        return check_new_password(value, "A nova senha")


class UserResponse(BaseModel):
    id: str
    nome: str
    email: EmailStr
    role: str
    rt_nome: str | None = None
    rt_registro: str | None = None

    model_config = ConfigDict(from_attributes=True)

    @computed_field
    @property
    def is_admin(self) -> bool:
        return self.role == "admin"


class TwoFactorChallenge(BaseModel):
    requires_2fa: bool = True
    challenge_token: str
    method: str


def _clean_code(value: str) -> str:
    code = value.replace(" ", "")
    if len(code) != 6 or not (code.isascii() and code.isdigit()):
        raise ValueError("Informe o código de 6 dígitos.")
    return code


class TwoFactorCode(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(max_length=16)

    @field_validator("code")
    @classmethod
    def clean_code(cls, value: str) -> str:
        return _clean_code(value)


class TwoFactorVerify(TwoFactorCode):
    challenge_token: str = Field(max_length=256)


class TwoFactorDisable(BaseModel):
    model_config = ConfigDict(extra="forbid")

    password: str = Field(min_length=1, max_length=128)


class ProfileNameUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nome: str = Field(min_length=2, max_length=120)

    @field_validator("nome")
    @classmethod
    def clean_nome(cls, value: str) -> str:
        return clean_text(value, 2, 120, "Nome")


class PasswordUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        return check_new_password(value, "A nova senha")

    @model_validator(mode="after")
    def passwords_must_differ(self):
        if self.new_password == self.current_password:
            raise ValueError("A nova senha deve ser diferente da senha atual.")
        return self

