import asyncio
import smtplib
import ssl
from email.message import EmailMessage

from app.services.system_settings import SmtpConfig

_TIMEOUT_SECONDS = 15


def _send(config: SmtpConfig, message: EmailMessage) -> None:
    context = ssl.create_default_context()
    if config.use_tls and config.port == 465:
        server = smtplib.SMTP_SSL(config.host, config.port, timeout=_TIMEOUT_SECONDS, context=context)
    else:
        server = smtplib.SMTP(config.host, config.port, timeout=_TIMEOUT_SECONDS)
    with server:
        if config.use_tls and config.port != 465:
            server.starttls(context=context)
        if config.user:
            server.login(config.user, config.password)
        server.send_message(message)


async def send_email(config: SmtpConfig, to: str, subject: str, body: str) -> None:
    message = EmailMessage()
    message["From"] = config.sender
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    await asyncio.to_thread(_send, config, message)


def describe_smtp_error(exc: Exception) -> str:
    """Explica a falha ao administrador sem repassar o texto bruto do servidor."""
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        return "O servidor SMTP recusou o usuário ou a senha."
    if isinstance(exc, smtplib.SMTPNotSupportedError):
        return "O servidor SMTP não oferece um recurso exigido. Confira a porta, o TLS e se ele aceita login."
    if isinstance(exc, (smtplib.SMTPSenderRefused, smtplib.SMTPRecipientsRefused)):
        return "O servidor SMTP recusou o remetente ou o destinatário. Confira o campo Remetente."
    if isinstance(exc, ssl.SSLError):
        return "Falha de TLS com o servidor SMTP. Confira a porta e o certificado do servidor."
    if isinstance(exc, smtplib.SMTPException):
        return f"O servidor SMTP interrompeu o envio ({type(exc).__name__})."
    if isinstance(exc, OSError):
        return (
            "Não foi possível conectar ao servidor SMTP. Confira o host, a porta e se o backend tem saída de rede "
            "(docker-compose.smtp.yml)."
        )
    return f"Falha ao enviar o e-mail ({type(exc).__name__})."
