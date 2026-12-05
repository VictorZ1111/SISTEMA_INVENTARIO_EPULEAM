import "reflect-metadata";
import { validateSync } from "class-validator";
import { CrearUsuarioDto } from "./dto/crear-usuario.dto";
import { ActualizarUsuarioDto } from "./dto/actualizar-usuario.dto";

function erroresTelefono(dto: object): number {
  return validateSync(dto).filter((error) => error.property === "telefono").length;
}

describe("Celular opcional de 10 dígitos", () => {
  for (const Clase of [CrearUsuarioDto, ActualizarUsuarioDto]) {
    it(`${Clase.name}: permite no registrar celular`, () => {
      const dto = new Clase();
      dto.telefono = "";
      expect(erroresTelefono(dto)).toBe(0);
      dto.telefono = undefined;
      expect(erroresTelefono(dto)).toBe(0);
    });

    it(`${Clase.name}: acepta 10 dígitos numéricos`, () => {
      const dto = new Clase();
      dto.telefono = "0991234567";
      expect(erroresTelefono(dto)).toBe(0);
    });

    it(`${Clase.name}: rechaza letras, menos de 10 y más de 10`, () => {
      const dto = new Clase();
      for (const valor of ["09912", "09912345678", "09912abc67"]) {
        dto.telefono = valor;
        expect(erroresTelefono(dto)).toBeGreaterThan(0);
      }
    });
  }
});
