# Revisión manual de accesibilidad de autenticación

Estado: **pendiente**. Las pruebas automatizadas de teclado y roles no verifican
lo que anuncia un lector de pantalla ni constituyen una auditoría completa.

Usar exclusivamente el emulador local y cuentas de prueba; no usar credenciales
reales. Registrar fecha, sistema operativo, navegador, lector de pantalla,
versiones, resultado y cualquier incidencia para cada combinación comprobada.
Como mínimo, revisar VoiceOver con Safari en macOS y NVDA con Firefox o Chrome
en Windows, si están disponibles.

## Recorridos

- [ ] Iniciar sesión: nombres y tipos de campos, orden de lectura y foco,
      validación y anuncio de errores y estado de operación.
- [ ] Recuperar contraseña: etiquetas, envío mediante teclado y anuncio del
      resultado sin revelar si existe la cuenta.
- [ ] Gestionar cuenta: identidad, envío de verificación y anuncio del resultado;
      cambio de contraseña y correo, errores y confirmaciones disponibles.
- [ ] Eliminar cuenta: advertencia, desplazamiento del foco al abrir, error de
      contraseña, cancelación y retorno del foco; probar la eliminación final
      únicamente con una cuenta desechable del emulador.
- [ ] Cerrar sesión y comprobar el contenido y foco posteriores.
- [ ] Revisar orden de encabezados, foco visible, zoom y navegación en ambos idiomas.

Anotar también cualquier diferencia de configuración de navegación por teclado;
en WebKit sobre macOS la prueba automatizada utiliza `Alt+Tab` para recorrer
controles. No marcar una combinación como verificada sin ejecutarla manualmente.
