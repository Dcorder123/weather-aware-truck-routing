.PHONY: up down test-backend test-frontend lint-backend lint-frontend

up:
	docker compose up --build

down:
	docker compose down

test-backend:
	python3 -m unittest discover -s backend/routing/tests -v

lint-backend:
	cd backend && ruff check .

test-frontend:
	cd frontend && npm test -- --run

lint-frontend:
	cd frontend && npx tsc --noEmit && npm run build
