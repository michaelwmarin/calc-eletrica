#!/usr/bin/env bash
set -euo pipefail

echo "=== 1. Varredura de segredos no histórico do Git ==="
gitleaks detect --source . --verbose --report-path security-gitleaks.json

echo "=== 2. Auditoria de dependências Python ==="
pip-audit -r backend/requirements.txt

echo "=== 3. Auditoria de dependências Node ==="
(cd frontend && npm audit --audit-level=moderate)

echo "=== 4. Testes de motor elétrico + segurança (Auth, IDOR, CSRF, XSS, Upload) ==="
pytest backend/tests/ -v --junitxml=security-report.xml

echo "Auditoria concluída. Relatórios gerados: security-gitleaks.json e security-report.xml"