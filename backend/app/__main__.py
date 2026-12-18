"""`python -m app [--reload]`: serve the API on PORT from the shared .env (default 3000)."""

import argparse
import logging

import uvicorn

from app.core.config import BACKEND_DIR, get_settings


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m app", description=__doc__)
    parser.add_argument("--reload", action="store_true", help="restart on code changes (dev)")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(levelname)s:     [%(name)s] %(message)s")
    uvicorn.run(
        "app.main:app",
        # All interfaces, like the old Node server, so `localhost` works over IPv4 and Vite's proxy.
        host="0.0.0.0",
        port=get_settings().port,
        reload=args.reload,
        reload_dirs=[str(BACKEND_DIR / "app")] if args.reload else None,
    )


if __name__ == "__main__":
    main()
