from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


def _clean_text(value: str, min_len: int, max_len: int, label: str) -> str:
    cleaned = value.strip()
    if any(ord(ch) < 32 for ch in cleaned):
        raise ValueError(f"{label} contém caracteres de controle inválidos.")
    if len(cleaned) < min_len:
        raise ValueError(f"{label} deve ter pelo menos {min_len} caracteres.")
    if len(cleaned) > max_len:
        raise ValueError(f"{label} deve ter no máximo {max_len} caracteres.")
    return cleaned


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nome: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("nome")
    @classmethod
    def clean_nome(cls, value: str) -> str:
        return _clean_text(value, 2, 120, "Nome")

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("A senha não pode ser composta apenas por espaços.")
        return value


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserResponse(BaseModel):
    id: str
    nome: str
    email: EmailStr
    role: str
    rt_nome: str | None = None
    rt_registro: str | None = None

    model_config = ConfigDict(from_attributes=True)


class ProfileNameUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nome: str = Field(min_length=2, max_length=120)

    @field_validator("nome")
    @classmethod
    def clean_nome(cls, value: str) -> str:
        return _clean_text(value, 2, 120, "Nome")


class PasswordUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("A nova senha não pode ser composta apenas por espaços.")
        return value

    @model_validator(mode="after")
    def passwords_must_differ(self):
        if self.new_password == self.current_password:
            raise ValueError("A nova senha deve ser diferente da senha atual.")
        return self

