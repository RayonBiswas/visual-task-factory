# Visual Task Factory: reproducible run for judges.
#   docker build -t vtf .
#   docker run --rm vtf                      # full check: tests, generate, verify, selftest, baselines
#   docker run --rm -e ANTHROPIC_API_KEY vtf vtf eval samples/package-v1 --backend claude --conditions image text --limit 120 --out runs/claude
FROM python:3.12-slim

# Bundled DejaVu fonts (vtf/fonts) + a pinned Pillow make every image byte-identical to the shipped sample
# package (gate G3 / vtf verify). No system packages are needed.
WORKDIR /app
COPY pyproject.toml README.md ./
COPY vtf ./vtf
RUN pip install --no-cache-dir "pillow==13.0.0" "pytest>=8" "anthropic>=0.70" && pip install --no-cache-dir -e .
COPY tests ./tests
COPY samples ./samples
COPY scripts ./scripts
COPY tools ./tools
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
CMD ["bash", "scripts/reproduce.sh"]
