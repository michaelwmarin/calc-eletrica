import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.api.v1.profile import RtProfileUpdate, clean_optional_rt


def test_rt_profile_valida_limites_e_limpa_espacos() -> None:
    payload = RtProfileUpdate(rt_nome="  Carlos Silva  ", rt_registro="   ")
    assert clean_optional_rt(payload.rt_nome) == "Carlos Silva"
    assert clean_optional_rt(payload.rt_registro) is None
    assert clean_optional_rt(None) is None

    with pytest.raises(ValidationError):
        RtProfileUpdate(rt_nome="x" * 121)
    with pytest.raises(ValidationError):
        RtProfileUpdate(rt_registro="x" * 61)


def test_endpoints_profile_rt_protegidos() -> None:
    from app.main import app

    client = TestClient(app)
    assert client.get("/v1/profile/rt").status_code == 401
    assert client.put("/v1/profile/rt", json={"rt_nome": "Ana"}).status_code == 403
