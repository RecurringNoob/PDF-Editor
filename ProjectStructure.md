# PDF Editor Pro - Complete File Structure

```
pdf-editor-pro/
│
├── public/                          # Static assets (if any)
│
├── src/                             # Source code
│   │
│   ├── components/                  # React Components
│   │   │
│   │   ├── layout/                  # Layout Components
│   │   │   ├── Header.jsx          # Top navigation bar
│   │   │   ├── Toolbar.jsx         # Left sidebar with tools
│   │   │   └── PropertiesPanel.jsx # Right sidebar with properties
│   │   │
│   │   ├── canvas/                  # Canvas Components
│   │   │   ├── Canvas.jsx          # Main PDF canvas and interaction
│   │   │   └── TextInput.jsx       # Text annotation input
│   │   │
│   │   └── ui/                      # Reusable UI Components
│   │       ├── ColorPicker.jsx     # Color selection component
│   │       ├── Slider.jsx          # Range input slider
│   │       └── PageNavigator.jsx   # Page navigation controls
│   │
│   ├── hooks/                       # Custom React Hooks
│   │   ├── usePDF.js               # PDF document management
│   │   ├── useAnnotations.js       # Annotation state management
│   │   ├── useHistory.js           # Undo/Redo functionality
│   │   └── useCanvasInteraction.js # Canvas event handling
│   │
│   ├── utils/                       # Utility Functions
│   │   ├── geometry.js             # Geometric calculations & hit detection
│   │   ├── pdf.js                  # PDF loading, rendering & export
│   │   └── rendering.js            # Canvas annotation rendering
│   │
│   ├── constants/                   # Constants & Configuration
│   │   └── index.js                # Tool definitions, colors, limits
│   │
│   ├── App.jsx                      # Main Application Component
│   ├── main.jsx                     # React entry point
│   └── index.css                    # Global styles
│
├── index.html                       # HTML entry point
├── package.json                     # NPM dependencies & scripts
├── vite.config.js                   # Vite configuration
├── tailwind.config.js               # Tailwind CSS configuration
├── postcss.config.js                # PostCSS configuration
├── PROJECT_STRUCTURE.md             # This file
└── README.md                        # Project documentation
```

## Component Hierarchy

```
App
├── Header
├── Toolbar
├── Canvas
│   └── TextInput (conditional)
└── PropertiesPanel
    ├── ColorPicker
    ├── Slider (x3)
    └── PageNavigator
```

## Data Flow

```
┌─────────────────────────────────────────────────────┐
│                      App.jsx                         │
│  ┌────────────────────────────────────────────────┐ │
│  │ State Management (via hooks)                   │ │
│  │  • usePDF()                                    │ │
│  │  • useAnnotations()                            │ │
│  │  • useHistory()                                │ │
│  │  • useCanvasInteraction()                      │ │
│  └────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
           │           │            │            │
           ▼           ▼            ▼            ▼
    ┌─────────┐  ┌─────────┐  ┌────────┐  ┌──────────┐
    │ Header  │  │Toolbar  │  │Canvas  │  │Properties│
    └─────────┘  └─────────┘  └────────┘  └──────────┘
```

## Module Responsibilities

### Components Layer
- **Presentation**: Render UI elements
- **User Interaction**: Handle clicks, inputs
- **Prop Reception**: Receive data from parent
- **Event Emission**: Notify parent of user actions

### Hooks Layer
- **State Management**: Manage component state
- **Business Logic**: Implement core functionality
- **Side Effects**: Handle external interactions
- **API Abstraction**: Provide clean interfaces

### Utils Layer
- **Pure Functions**: No side effects
- **Calculations**: Geometric computations
- **Transformations**: Data manipulation
- **I/O Operations**: File handling, rendering

### Constants Layer
- **Configuration**: App-wide settings
- **Definitions**: Tool specifications
- **Limits**: Constraints and boundaries
- **Defaults**: Initial values

## Key Features by Module

### usePDF Hook
- Load PDF files
- Render pages to canvas
- Handle zoom controls
- Navigate between pages

### useAnnotations Hook
- Create annotations
- Update annotations
- Delete annotations
- Select/deselect annotations
- Filter by page

### useHistory Hook
- Save state snapshots
- Undo operations
- Redo operations
- Manage history stack

### useCanvasInteraction Hook
- Register canvas references
- Find annotations at point
- Hit detection delegation

### Canvas Component
- Display PDF
- Handle mouse interactions
- Draw previews
- Manage text input

### Rendering Utils
- Draw annotations
- Draw preview shapes
- Handle different annotation types
- Apply styles

### Geometry Utils
- Calculate distances
- Hit detection
- Point-to-segment distance
- Canvas coordinate conversion


## Benefits of This Structure

1. **Modularity**: Each file has a single, clear purpose
2. **Reusability**: Components and hooks can be reused
3. **Testability**: Easier to unit test individual modules
4. **Maintainability**: Changes are isolated and predictable
5. **Scalability**: Easy to add new features
6. **Collaboration**: Multiple developers can work simultaneously
7. **Code Organization**: Logical grouping by functionality
8. **Import Clarity**: Clear dependency structure