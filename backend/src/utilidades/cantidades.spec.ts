import { cantidadNumerica, cantidadValida, redondearCantidad } from "./cantidades";

describe("Cantidades por unidad de medida", () => {
  it("admite hasta tres decimales cuando la unidad lo permite", () => {
    expect(cantidadValida(2.5, true)).toBe(true);
    expect(cantidadValida(0.001, true)).toBe(true);
    expect(cantidadValida(1.0001, true)).toBe(false);
  });
  it("rechaza fracciones para unidades enteras", () => {
    expect(cantidadValida(1.5, false)).toBe(false);
    expect(cantidadValida(2, false)).toBe(true);
    expect(cantidadValida(-1, true)).toBe(false);
    expect(cantidadValida(Infinity, true)).toBe(false);
  });
  it("conserva precisión en entregas, devoluciones y reversas", () => {
    expect(redondearCantidad(0.3 - 0.1)).toBe(0.2);
    expect(redondearCantidad(0.1 + 0.2)).toBe(0.3);
    expect(cantidadNumerica.from("2.500")).toBe(2.5);
    expect(cantidadNumerica.from(null)).toBeNull();
  });
});
