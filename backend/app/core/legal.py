"""Regras dos dados legais, as mesmas para as variáveis LEGAL_* e para o painel."""

import re
from urllib.parse import urlsplit

from email_validator import EmailNotValidError, validate_email

# Versão dos textos padrão de /termos e /privacidade. Atualize no mesmo commit que mudar um deles.
DEFAULT_LEGAL_VERSION = "2026-12-28"

OPERATOR_NAME_MAX = 160
CONTACT_EMAIL_MAX = 254
CONTACT_URL_MAX = 500
DOCUMENT_MAX = 40
# Tamanho de users.terms_version, que guarda a versão aceita em cada cadastro
VERSION_MAX = 32
BODY_MAX = 20_000

# Caracteres de controle, separadores de linha e marcas que invertem a direção do texto na tela
_CONTROL = re.compile("[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]")
# Mais restrito que o padrão: "?" e "&" acrescentariam campos à mensagem aberta por um link mailto:
_EMAIL = re.compile(r"[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+")
# Sem usuário e senha (https://site.conhecido@outro.site) nem caracteres que sairiam do atributo HTML
_HTTP_URL = re.compile(r"https?://[^\s/?#@\\<>\"'`]+(?:[/?#][^\s\\<>\"'`]*)?", re.IGNORECASE)


def clean_legal_text(value: str, label: str, limit: int, *, multiline: bool = False) -> str:
    text = value.replace("\r\n", "\n").strip()
    checked = text.replace("\n", "").replace("\t", "") if multiline else text
    if _CONTROL.search(checked):
        raise ValueError(f"{label} tem caracteres de controle não aceitos.")
    if len(text) > limit:
        raise ValueError(f"{label} deve ter no máximo {limit:,} caracteres.".replace(",", "."))
    return text


def check_contact_email(value: str) -> str:
    if value:
        try:
            if not _EMAIL.fullmatch(value):
                raise EmailNotValidError
            validate_email(value, check_deliverability=False)
        except EmailNotValidError:
            raise ValueError("Informe um e-mail de contato válido.") from None
    return value


def check_contact_url(value: str) -> str:
    """Vira um link em páginas públicas: somente http e https."""
    if value:
        try:
            parts = urlsplit(value)
            valid = bool(_HTTP_URL.fullmatch(value) and parts.hostname and parts.port != 0)
        except ValueError:
            valid = False
        if not valid:
            raise ValueError("Informe um link de contato completo, começando com https:// ou http://.")
    return value
