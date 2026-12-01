-- Los iconos de página pasan de emoji a iconos Material con color: "mi:clave" o "mi:clave:#RRGGBB".
-- Se siguen aceptando emojis antiguos. La columna crece para guardar la clave y el color.
ALTER TABLE paginas MODIFY icono VARCHAR(64) NULL;
