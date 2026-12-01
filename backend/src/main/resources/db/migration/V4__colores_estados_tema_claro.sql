-- Colores de estado con buen contraste sobre fondo claro (tema "ladrillo") y también legibles en oscuro.
UPDATE estados SET color = '#D97706' WHERE codigo = 'PENDIENTE';
UPDATE estados SET color = '#2563EB' WHERE codigo = 'CALIDAD';
UPDATE estados SET color = '#16A34A' WHERE codigo = 'TERMINADO';
