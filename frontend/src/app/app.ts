import { Component } from '@angular/core';
import { CityViewComponent } from './features/city-view/city-view.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CityViewComponent],
  template: `<app-city-view />`
})
export class App {}
