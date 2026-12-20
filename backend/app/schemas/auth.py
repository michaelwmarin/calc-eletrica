from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator


class RegisterRequest(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserResponse(BaseModel):
    id: str
    nome: str
    email: EmailStr
    role: str
    rt_nome: str | None = None
    rt_registro: str | None = None

    model_config = {"from_attributes": True}


class ProfileNameUpdate(BaseModel):
    nome: str = Field(min_length=2, max_length=120)

    @field_validator("nome")
    @classmethod
    def clean_nome(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Nome deve ter pelo menos 2 caracteres.")
        if len(cleaned) > 120:
            raise ValueError("Nome deve ter no máximo 120 caracteres.")
        return cleaned


class PasswordUpdate(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def passwords_must_differ(self):
        if self.new_password == self.current_password:
            raise ValueError("A nova senha deve ser diferente da senha atual.")
        return self
