; tell Windows to redraw icons, so an old cached icon is not shown after installing
!macro customInstall
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
