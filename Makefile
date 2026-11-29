# The command contract every repo meets, whatever the stack.
# CI runs: make install lint test

.PHONY: install test lint run build

install:
	npm ci

test:
	npx vitest run

lint:
	npx prettier --check .
	npx eslint .
	npx tsc --noEmit

run:
	npx vite

build:
	npx vite build
