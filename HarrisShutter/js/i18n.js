/**
 * i18n.js — Texts of HarrisShutter.
 * The English texts of the page are in index.html: `en` only has the ones that the program writes.
 */
(function () {
  if (window.HarrisShutterI18n) return;

  const translations = {
    en: {
      statusNeedImages: 'Please load all three images.',
      statusLoadError: 'Could not read {name}. Is it an image?',
      statusDone: 'Fusion generated: {width}×{height} ({mode}).',
      statusSaving: 'Preparing the file…',
      statusSaveError: 'The file could not be created. The image may be too large for this browser.',
    },
    es: {
      pageTitle: 'HarrisShutter - Fusión de canales RGB/CYM',
      subtitle: 'Fusión de canales RGB/CYM para composiciones Harris Shutter',
      introTitle: '¿Qué es Harris Shutter?',
      introText: 'El obturador de Harris era, originalmente, un dispositivo que alternaba tres filtros de color mientras se tomaba una imagen. La exposición se dividía en tres subexposiciones, cada una con un color diferente. En fotografía digital, un efecto similar puede lograrse tomando un canal de cada una de tres imágenes y combinándolos. Cuando algo cambia entre las imágenes, la mezcla de colores produce un efecto característico que depende de los canales que se combinen. También influyen la luz y los colores de la escena. El patrón puede ser aditivo, en el que se distinguen el rojo, el verde y el azul. En escenas más brillantes es más sustractivo, y destacan el cian, el amarillo y el magenta.<br><br>Esta herramienta combina tres imágenes en la representación de color RGB o CYM. Además, un modo personalizado te permite elegir el color de cada imagen. Si los colores elegidos no son complementarios, el resultado puede perder información, porque no cubren todo el espectro original. Una vez generada, la imagen se puede ajustar antes de descargarla.',
      cfgTitle: 'Configuración de fusión',
      mode: 'Modo de color',
      modeCustom: 'Personalizado',
      presetAutumn: 'Otoño',
      presetNeon: 'Neón',
      presetEarth: 'Tierra',
      view: 'Vista',
      viewChannel: 'Canal',
      assignChannel: 'Asignar canal',
      customColor: 'Color personalizado',
      browse: 'Examinar',
      output: 'Salida',
      generate: 'Generar fusión',
      outputEditTitle: 'Edición de salida',
      outputEditHint: 'Ajustes básicos y reversibles de la salida, antes de descargarla.',
      reset: 'Restablecer ajustes',
      download: 'Descargar imagen',
      statusReady: 'Carga tres imágenes y genera.',
      statusNeedImages: 'Carga las tres imágenes.',
      statusLoadError: 'No se pudo leer {name}. ¿Es una imagen?',
      statusDone: 'Fusión generada: {width}×{height} ({mode}).',
      statusSaving: 'Preparando el fichero…',
      statusSaveError: 'No se pudo crear el fichero. Puede que la imagen sea demasiado grande para este navegador.',
    },
  };

  window.HarrisShutterI18n = window.SharedI18nCore.createI18n(translations);
})();
