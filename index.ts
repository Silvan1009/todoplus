import { registerRootComponent } from 'expo';

// Registriert den Hintergrund-Standort-Task, bevor die UI lädt (auch beim Headless-Start durch das OS).
import './src/background';
import App from './App';

registerRootComponent(App);
