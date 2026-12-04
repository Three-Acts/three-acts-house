import React from 'react';
import {createRoot} from 'react-dom/client';
import './tailwind.css';
import {Desk} from '@three-acts/workspace';
createRoot(document.getElementById('root')).render(<React.StrictMode><Desk/></React.StrictMode>);
