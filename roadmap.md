# Automatic line lookup
- [x] Apply the requested futuristic interface to line search, PDF import, itinerary selection and GPS navigation; verify mobile portrait and desktop.
- [x] Restyle GPS navigation with a Waze-inspired map, large next-stop display and floating map controls; verify mobile and desktop.
- [x] Verify official SPTrans and ARTESP sources for São Paulo and metropolitan Guarulhos lines.
- [x] Implement line-number search and import official directions into the existing navigator.
- [x] Test lookup, direction selection, mobile layout, unknown lines, and map opening (003 and 1016-10).
- [x] Make the app installable on the phone: app icon, manifest, home-screen install button; verified assets serve and the GPS flow still opens.
- [x] Show manual home-screen steps when the browser offers no install prompt (Android menu and iPhone share).
- [x] Publish so the phone can install from the public site (requested 2026-11-12).
- [ ] Municipal Guarulhos automatic lookup (requested again 2026-11-10): official city PDFs list streets and schedules only (no stop coordinates or route geometry); city sites are unreachable from the sandbox. Waiting on user's choice of approach.
# Spoken navigation and clear map
- [x] Verify turn/curve/return voice cues and next-stop display together in a simulated GPS journey (line 003, advance and near cues, no repeats, stop silences guidance; unit tests cover left/right/sharp/return).
- [x] Verify the clean active-GPS map with a compact bottom bar on portrait phone and desktop.
- [ ] Confirm roundabouts from explicit map data: map data services have not returned usable results; geometry alone cannot identify them safely.
