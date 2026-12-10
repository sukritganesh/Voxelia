// Compact side silhouettes stay readable in both the palette and the hotbar.
export function adventureIcon({ boat, aircraft, action, color }) {
  const path = (fill, d) => '<path fill="' + fill + '" d="' + d + '"/>';
  if (boat) {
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
