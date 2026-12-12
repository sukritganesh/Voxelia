// Compact side silhouettes stay readable in both the palette and the hotbar.
export function adventureIcon({ boat, aircraft, car, action, color }) {
  const path = (fill, d) => '<path fill="' + fill + '" d="' + d + '"/>';
  if (car) {
    const tall = car === 'van' || car === 'shuttle';
    const longRoof = tall || car === 'wagon' || car === 'suv';
    const roof = tall ? 8 : car === 'suv' || car === 'pickup' ? 11 : 13;
    const tail = longRoof ? 29 : car === 'pickup' ? 18 : 21;
    return (
      path(color, `M2 18l5-2 5-${17 - roof}h${tail - 12}l2 ${17 - roof} 7 1v5H2z`) +
      path(
        '#324954',
        `M9 16l4-${15 - roof}h3v${16 - roof}zm9 0v-${16 - roof}h${Math.max(1, tail - 18)}l1 ${16 - roof}z`,
      ) +
      path('#ded6b9', 'M2 19h3v2H2z') +
      path('#414748', 'M2 22h28v2H2z') +
      [8, 25]
        .map(
          (x) =>
            `<circle cx="${x}" cy="23" r="3.2" fill="#252c30"/><circle cx="${x}" cy="23" r="1.3" fill="#adb6b4"/>`,
        )
        .join('')
    );
  }
  if (boat) {
    if (boat === 'sailboat')
      return (
        path('#334d66', 'M2 22l8 2h20l-5 5H9z') +
        path('#875f40', 'M17 3h1v20h-1z') +
        path(color, 'M16 4v17H3z') +
        path('#d89d77', 'M19 6l9 15h-9z')
      );
    if (boat === 'cruiser')
      return (
        path('#324f67', 'M1 18l9 2h21l-5 8H10z') +
        path(color, 'M5 17l6-5h4l3-5h5l2 5h2l2 7H8z') +
        path('#568090', 'M12 13h5l-1 3h-7zm7 0h6l1 3h-8zm0-5h3l1 3h-6z')
      );
    if (boat === 'speedboat')
      return (
        path(color, 'M1 18l12 2h18l-4 6H12l-8-4z') +
        path('#f1dfbb', 'M3 17h8l5-2h3l1 2h8l3 2H12zM11 22h17l-1 1H14z') +
        path('#79a0ac', 'M13 16l4-5h3v5z')
      );
    if (boat === 'pwc')
      return (
        path('#283a45', 'M2 20l12 2h16l-4 5H11z') +
        path(color, 'M3 19l7-5h5l2 4h7l3-2 3 4-3 2H13z') +
        path('#40535b', 'M9 14l2-2h3l4 4-2 1-4-3zm8 3h8l-2 2h-6z')
      );
    if (boat === 'airboat')
      return (
        path(color, 'M1 20l9 2h20l-2 4H9l-5-2z') +
        path('#c7ad81', 'M11 17h5v6h-2v-4h-3z') +
        path('#435346', 'M20 8l3-2h4l3 3v8l-3 3h-4l-3-3zm2 2v6l2 2h2l2-2v-6l-2-2h-2z') +
        path('#9a7147', 'M23 9l3 1v3l1 4-3-1v-3z')
      );
    const motor = !['kayak', 'rowboat'].includes(boat);
    const hull = boat === 'kayak' ? 'M1 18l10-4h11l9 2-9 6H8z' : 'M2 14l8 4h21l-5 8H10l-6-5z';
    return (
      path(color, hull) +
      path('#e8cba0', motor ? 'M8 15h6l5-4h4v6H9z' : 'M6 16l6-3h8l5 2-7 2z') +
      (motor
        ? path('#4a5558', 'M25 13h5v9h-4v-5h-1z')
        : path('#e2b576', 'M4 22l6-7 2 1 12-10 2 2-13 10-1 3-5 4z'))
    );
  }
  if (aircraft) {
    if (aircraft === 'floatplane')
      return (
        path(color, 'M2 10h3l4 6 14-3 5 2v3l-17 3-8-3z') +
        path('#91b9c2', 'M14 15l2-4h6l2 3z') +
        path('#c99155', 'M7 8h18v3H10z') +
        path('#475c63', 'M28 10h1v12h-1zM9 20h2l2 4h-2zm9-1h2l2 4h-2z') +
        path('#a6b9b7', 'M8 22l14-2h6l-3 3-13 1z') +
        path('#507b80', 'M5 25l15-2h8l-4 4-14 1z')
      );
    if (aircraft === 'jet')
      return (
        path(color, 'M16 1l3 8v4l11 9v3l-10-3 4 6-1 2-6-3h-2l-6 3-1-2 4-6-10 3v-3l11-9V9z') +
        path('#384854', 'M16 7l1.5 4v4L16 17l-1.5-2v-4zM13 22l-2 5 3-2zm6 0l2 5-3-2z') +
        path('#c89d7b', 'M14 26h4l-1 3h-2z')
      );
    if (aircraft === 'mustang')
      return (
        path(color, 'M15 5h3l1 4v4l10 4v4l-11-2-1 5 4 3v2l-5-1-6 1v-2l4-3-1-5-11 2v-4l11-4V9z') +
        path('#ab4540', 'M15 3h3v4h-3zm-1 20h4l-1 5h-2z') +
        path('#354d59', 'M15 10h3v5h-3zM8 3h16v1H8z') +
        path('#ede9da', 'M5 17l3-1v3l-3 1zm19 0h3v2h-3z')
      );
    if (aircraft === 'fortress')
      return (
        path(color, 'M15 2h2l2 4v7l11 4v4l-12-3-1 7 5 2v2l-6-1-6 1v-2l5-2-1-7-12 3v-4l11-4V6z') +
        path('#c4bc98', 'M5 13h2v5H5zm5-3h2v7h-2zm10 0h2v7h-2zm5 3h2v5h-2z') +
        path('#3e4d43', 'M3 13h6v1H3zm5-3h6v1H8zm10 0h6v1h-6zm5 3h6v1h-6z') +
        path('#a7c2c6', 'M15 5h2l1 3h-4z')
      );
    const wing =
      aircraft === 'trainer'
        ? 'M8 9h15v3H11zM13 12h2l-2 7h-1z'
        : aircraft === 'biplane'
          ? 'M7 7h17v3H9zM10 10h2v7h-2zm8 0h2v7h-2zM8 17h17v3H8z'
          : 'M7 18l15-7 3 1-9 8z';
    return (
      path(color, 'M2 12h3l3 5 16-3 5 2v3l-18 3-8-3z') +
      path('#a1bfc4', 'M16 15l2-4h4l3 4z') +
      path('#dfba76', wing) +
      path('#4e5653', 'M27 10h2v15h-2zM9 22h3v4H9zm10-1h3v4h-3z')
    );
  }
  if (action === 'arrow')
    return '<path fill="none" stroke="#97693e" stroke-width="3" d="M4 27Q6 9 26 4"/><path fill="none" stroke="#dfd3b0" d="m4 27 22-23"/><path fill="none" stroke="#6b543c" stroke-width="2" d="m7 24 18-18"/><path fill="#7e9093" d="m21 6 7-3-3 7z"/>';
  if (action === 'fire')
    return (
      path('#eb7135', 'M6 24v-7l5 2 3-14 5 8 4-5 3 12-2 6-6 4h-7z') +
      path('#ffd36a', 'M12 24l3-9 2 5 4-3-1 8-4 3z')
    );
  if (action === 'frag' || action === 'incendiary')
    return (
      path('#a4aaa0', 'M13 4h7l5 4v7h-3l-1-6h-8z') +
      path(color, 'M11 9h9l5 7v8l-5 5h-9l-5-5v-9z') +
      path(action === 'frag' ? '#526447' : '#f8ce81', 'M8 16h15v3H8zm2 6h12v2H10z')
    );
  if (action === 'rocket')
    return (
      path('#424d4c', 'M2 22l21-13 3 5L5 27zM11 23l3-2 3 4-3 2z') +
      path(color, 'M17 12l5-6 8-3-4 9-6 4z') +
      path('#cbac73', 'M8 20l5-3 3 4-5 3z')
    );
  if (action === 'dynamite')
    return (
      path('#a29b7d', 'M19 11V7l3-4h4v2h-3l-2 3v4z') +
      path(color, 'M8 10l11-3 5 2 3 16-13 4-3-2z') +
      path('#ead6a3', 'M10 16l14-4 1 5-14 4z')
    );
  return null;
}
