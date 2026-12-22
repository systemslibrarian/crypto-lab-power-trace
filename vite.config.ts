import { defineConfig, configDefaults } from "vitest/config";
import pyodideAssets from 'crypto-lab-hidden-bit/vite-pyodide';
import pythonKit from 'crypto-lab-hidden-bit/vite-python-kit';

export default defineConfig({
  worker: { format: 'es' as const },
  plugins: [
    pyodideAssets(),
    pythonKit({ directory: 'python', fileName: 'power-trace-python-kit.zip', prefix: 'power-trace-python-kit' }),
  ],
  base: "/crypto-lab-power-trace/",
  // The shared Challenge component is ES2022 code.
  build: { target: "es2022" },
  test: {
    include: ["src/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "e2e/**"],
  },
});
