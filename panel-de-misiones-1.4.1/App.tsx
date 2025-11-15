

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';

// --- TYPES ---
type MissionType = 'mision' | 'automision' | 'evento_obligatorio' | 'evento_opcional' | 'aporte' | 'egg' | 'contribucion';

interface Mission {
    codigo: string;
    nombre: string;
    points: number;
    semana: number;
    type: MissionType;
    note: string;
    sentToGES: boolean;
    completed?: boolean;
    status?: {
        proposed: boolean;
        completed: boolean;
    };
}

interface MissionFormData {
    type: MissionType;
    semana?: number;
    codigo?: string;
    nombre?: string;
    points?: number;
    category?: string; // For M/A (final category), EO/EOP (software)
    subtipo?: string;
    typeCode?: string; // Short code like 'M', 'EO'
}


type MissionData = Record<string, Mission[]>;
type CategoryCollapseStates = Record<string, boolean>;
type SectionCollapseStates = {
    filter: boolean;
    stats: boolean;
    ges: boolean;
};

// --- CONSTANTS ---
const initialMissionData: MissionData = { "Blender": [], "Figma": [], "SolidWorks": [] };
const META_HECHAS = 15;
const META_PROPUESTAS = 5;


// --- HELPER FUNCTIONS ---
function copyTextToClipboard(text: string, buttonElement: HTMLButtonElement) {
    if (!text || text.includes('Nada para enviar')) {
        const originalText = buttonElement.innerHTML;
        buttonElement.innerHTML = 'Nada';
        setTimeout(() => {
            buttonElement.innerHTML = originalText;
        }, 1500);
        return;
    }
    navigator.clipboard.writeText(text.replace(/; /g, '\n')).then(() => {
        const originalButtonText = buttonElement.innerHTML;
        buttonElement.innerHTML = '<i class="fas fa-check mr-1"></i> Copiado';
        buttonElement.classList.add('completed');
        setTimeout(() => {
            buttonElement.innerHTML = originalButtonText;
            buttonElement.classList.remove('completed');
        }, 2000);
    }).catch(err => {
        console.error('No se pudo copiar', err);
    });
}

// --- SPLASH SCREEN COMPONENT ---
const SplashScreen: React.FC<{ onNavigate: (section: string) => void }> = ({ onNavigate }) => {
    return (
        <div className="splash-screen-container fade-in">
            <div className="text-center">
                <div className="splash-title-wrapper">
                    <h1 className="splash-title">IODI</h1>
                    <span className="splash-text">Egg para Nacho</span>
                </div>
                <div className="splash-menu">
                    <button className="splash-menu-button" onClick={() => onNavigate('add')}>
                        Añadir Tarea
                    </button>
                    <button className="splash-menu-button" onClick={() => onNavigate('filter')}>
                        Filtrar Tareas
                    </button>
                     <button className="splash-menu-button" onClick={() => onNavigate('stats')}>
                        Estadísticas Sem.
                    </button>
                    <button className="splash-menu-button" onClick={() => onNavigate('ges')}>
                        Enviar al GES
                    </button>
                    <button className="splash-menu-button" onClick={() => onNavigate('categories')}>
                        Softwares
                    </button>
                </div>
            </div>
             <div className="splash-footer">
                <span>Panel de Misiones 1.4.1</span>
                <span>Copyright IODI. Do not distribute!</span>
            </div>
        </div>
    );
};

// --- MINECRAFT CHAT FORM COMPONENT ---
const MinecraftChatForm: React.FC<{
    onAddMission: (mission: MissionFormData) => boolean,
}> = ({ onAddMission }) => {
    const [step, setStep] = useState(0);
    const [currentFlow, setCurrentFlow] = useState<string[] | null>(null);
    const [currentInput, setCurrentInput] = useState('');
    const [chatLog, setChatLog] = useState<string[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [missionParts, setMissionParts] = useState<Partial<MissionFormData>>({});
    
    const inputRef = useRef<HTMLInputElement>(null);

    const flows: Record<string, string[]> = {
        M: ['codigo', 'semana', 'category'],
        A: ['codigo', 'semana', 'category'],
        EO: ['nombre', 'semana', 'category', 'puntos'],
        EOP: ['subtipo', 'nombre', 'semana', 'category', 'puntos'],
        AP: ['nombre', 'semana'],
        EGG: ['nombre', 'semana'],
    };

    const promptLabels: Record<string, string> = {
        initial: '/Tipo (M,A,EO,EOP,AP,EGG)', codigo: '/Código',
        semana: '/Semana', category: '/Software', nombre: '/Nombre',
        puntos: '/Puntos', subtipo: '/Subtipo (CAD,UX-UI,RP,CO,Replay)',
    };
    const specificPrompts: Record<string, Record<string, string>> = {
        AP: { nombre: '/Qué aportó?' },
        EGG: { nombre: '/Qué encontró?' },
    };
    
    const normalizeSubtype = (input: string): string | null => {
        const lowerInput = input.toLowerCase().replace(/[\s\/-]/g, '');
        if (['cad', 'cad'].includes(lowerInput)) return 'CAD';
        if (['uxui', 'uxxi', 'ux-ui'].includes(lowerInput)) return 'UX-UI';
        if (['rp', 'rp'].includes(lowerInput)) return 'RP';
        if (['co', 'co'].includes(lowerInput)) return 'CO';
        if (['replay', 'replay'].includes(lowerInput)) return 'Replay';
        return null;
    };


    const typeMap: Record<string, MissionType> = {
        'M': 'mision', 'A': 'automision', 'EO': 'evento_obligatorio',
        'EOP': 'evento_opcional', 'AP': 'aporte', 'EGG': 'egg'
    };
    const typeNameMap: Record<string, string> = {
        'M': 'Mision', 
        'A': 'Automision', 
        'EO': 'Evento Obligatorio',
        'EOP': 'Evento Opcional', 
        'AP': 'Aporte', 
        'EGG': 'Egg', 
    };


    useEffect(() => {
        if (!isSubmitting) {
            inputRef.current?.focus();
        }
    }, [step, isSubmitting, currentFlow]);
    
    const currentPartName = currentFlow ? currentFlow[step] : 'initial';
    const specificPrompt = missionParts.typeCode ? specificPrompts[missionParts.typeCode]?.[currentPartName] : null;
    const currentPrompt = !currentFlow ? promptLabels.initial : specificPrompt || promptLabels[currentPartName] || '...';
    
    const resetForm = useCallback(() => {
        setChatLog([]);
        setCurrentFlow(null);
        setStep(0);
        setMissionParts({});
        setIsSubmitting(false);
    }, []);

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && currentInput.trim() !== '' && !isSubmitting) {
            e.preventDefault();
            const userInput = currentInput.trim();

            if (!currentFlow) { // Step 0: Set mission type and flow
                const userType = userInput.toUpperCase();
                const flow = flows[userType];

                if (!flow) {
                    setChatLog(prev => [...prev, `${promptLabels.initial} ${userInput}`, `Error: Tipo inválido. Usa: ${Object.keys(flows).join(', ')}`]);
                    setCurrentInput('');
                    return;
                }
                
                setMissionParts({
                    type: typeMap[userType],
                    typeCode: userType
                });
                
                setCurrentFlow(flow);
                setStep(0);
                setChatLog(prev => [...prev, `${promptLabels.initial}_ ${typeNameMap[userType]}`]);
                setCurrentInput('');
            } else { // Follow the selected flow
                const currentPart = currentFlow[step];
                const newLogEntry = `${promptLabels[currentPart]} ${userInput}`;
                let updatedMissionParts: Partial<MissionFormData> = { ...missionParts };

                let error = '';

                switch (currentPart) {
                    case 'codigo':
                        updatedMissionParts.codigo = userInput;
                        break;
                    case 'nombre':
                        updatedMissionParts.nombre = userInput;
                        break;
                    case 'subtipo':
                        const normalizedSubtype = normalizeSubtype(userInput);
                        if (!normalizedSubtype) {
                            error = `Subtipo inválido. Usa: CAD, UX-UI, RP, CO, o Replay.`;
                        } else {
                            updatedMissionParts.subtipo = normalizedSubtype;
                        }
                        break;
                    case 'semana':
                        const week = parseInt(userInput, 10);
                        if (isNaN(week) || week < 1 || week > 52) {
                            error = 'Error: Semana inválida. Inténtalo de nuevo.';
                        } else {
                           updatedMissionParts.semana = week;
                        }
                        break;
                    case 'puntos':
                        const points = parseInt(userInput, 10);
                        if (isNaN(points)) {
                           error = 'Error: Puntos inválidos. Inténtalo de nuevo.';
                        } else {
                           updatedMissionParts.points = points;
                        }
                        break;
                    case 'category':
                        updatedMissionParts.category = userInput;
                        break;
                }
                
                if (error) {
                    setChatLog(prev => [...prev, newLogEntry, error]);
                    setCurrentInput('');
                    return;
                }

                setMissionParts(updatedMissionParts);
                setChatLog(prev => [...prev, newLogEntry]);
                setCurrentInput('');

                const nextStep = step + 1;
                if (nextStep >= currentFlow.length) {
                    setIsSubmitting(true);

                    // Add fixed points for AP and EGG
                    if (updatedMissionParts.typeCode === 'AP' || updatedMissionParts.typeCode === 'EGG') {
                        updatedMissionParts.points = 10;
                    }
                    
                    const success = onAddMission(updatedMissionParts as MissionFormData);
                    const feedback = success ? 'Tarea Añadida con Éxito!' : 'Error: El código de la tarea ya existe.';
                    setChatLog(prev => [...prev, feedback]);
                    setTimeout(resetForm, 3000);
                } else {
                    setStep(nextStep);
                }
            }
        }
    };

    return (
        <section className="mb-8 fade-in mc-panel">
            <div className="bg-black/50 p-4 font-mono text-white h-48 overflow-y-auto mb-2 flex flex-col-reverse">
                <div className="flex flex-col">
                    {[...chatLog].reverse().map((line, index) => (
                         <p key={index} className={`leading-relaxed ${line.startsWith('Tarea Añadida') ? 'text-green-400' : line.startsWith('Error') ? 'text-red-400' : 'text-white'}`}>
                            {line}
                        </p>
                    ))}
                </div>
            </div>
            <div className="flex items-center bg-black/70 border-t-2 border-gray-600">
                <label htmlFor="mission-chat-input" className="text-white p-2 whitespace-nowrap">{currentPrompt}_</label>
                <input
                    id="mission-chat-input"
                    ref={inputRef}
                    type="text"
                    value={currentInput}
                    onChange={(e) => setCurrentInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    className="bg-transparent text-white w-full p-2 outline-none placeholder:text-gray-500 disabled:opacity-50"
                    autoFocus
                    disabled={isSubmitting}
                />
            </div>
        </section>
    );
};


const App: React.FC = () => {
    // --- STATE MANAGEMENT ---
    const [missionData, setMissionData] = useState<MissionData>({});
    const [categoryCollapseStates, setCategoryCollapseStates] = useState<CategoryCollapseStates>({});
    const [sectionCollapseStates, setSectionCollapseStates] = useState<SectionCollapseStates>({
        filter: false,
        stats: true,
        ges: false,
    });
    const [currentFilter, setCurrentFilter] = useState({ text: '', status: 'all', week: 'all', ges: 'all' });
    const [editingMission, setEditingMission] = useState<{mission: Mission, category: string} | null>(null);
    const [celebratingMission, setCelebratingMission] = useState<{ codigo: string, points: number } | null>(null);
    const [newlyAddedMission, setNewlyAddedMission] = useState<string | null>(null);
    const [showSplash, setShowSplash] = useState(true);

    // --- REFS FOR NAVIGATION ---
    const addMissionRef = useRef<HTMLDivElement>(null);
    const filterRef = useRef<HTMLDivElement>(null);
    const gesRef = useRef<HTMLDivElement>(null);
    const weeklyStatsRef = useRef<HTMLDivElement>(null);
    const categoriesRef = useRef<HTMLElement>(null);


    // --- LOCAL STORAGE PERSISTENCE ---
    useEffect(() => {
        const savedData = localStorage.getItem('missionProgressData');
        const savedCollapseStates = localStorage.getItem('categoryCollapseStates');
        const savedSectionCollapse = localStorage.getItem('sectionCollapseStates');

        let data = savedData ? JSON.parse(savedData) : JSON.parse(JSON.stringify(initialMissionData));
        if (Object.keys(data).length === 0) {
            data = JSON.parse(JSON.stringify(initialMissionData));
        }

        setMissionData(data);
        setCategoryCollapseStates(savedCollapseStates ? JSON.parse(savedCollapseStates) : {});
        setSectionCollapseStates(savedSectionCollapse ? JSON.parse(savedSectionCollapse) : { filter: false, stats: true, ges: false });
    }, []);

    useEffect(() => {
        localStorage.setItem('missionProgressData', JSON.stringify(missionData));
        localStorage.setItem('categoryCollapseStates', JSON.stringify(categoryCollapseStates));
        localStorage.setItem('sectionCollapseStates', JSON.stringify(sectionCollapseStates));
    }, [missionData, categoryCollapseStates, sectionCollapseStates]);
    
    // --- COMPUTED VALUES ---
    const stats = useMemo(() => {
        let totalPoints = 0, completedMissions = 0, proposedAutoMissions = 0, completedAutoMissions = 0;
        // FIX: Add explicit type for 'mission' to prevent it from being inferred as 'unknown', which would cause a property access error on 'mission.type'.
        Object.values(missionData).flat().forEach((mission: Mission) => {
            if (mission.type === 'automision') {
                if (mission.status?.proposed) {
                    proposedAutoMissions++;
                    totalPoints += Number(mission.points);
                }
                if (mission.status?.completed) {
                    completedAutoMissions++;
                    totalPoints += Number(mission.points);
                }
            } else { // 'mision' and all new types
                if (mission.completed) {
                    completedMissions++; // This now includes missions, events, extras
                    totalPoints += Number(mission.points);
                }
            }
        });
        return { totalPoints, completedMissions, proposedAutoMissions, completedAutoMissions };
    }, [missionData]);

    const gesSummary = useMemo(() => {
        let realizadas: string[] = [];
        let propuestas: string[] = [];
        let eventos: string[] = [];
        let extras: string[] = [];
    
        Object.values(missionData).flat().forEach((mission: Mission) => {
            if (mission.sentToGES) return;
    
            if (mission.type === 'automision') {
                if (mission.status?.completed) {
                    realizadas.push(mission.codigo);
                }
                if (mission.status?.proposed) {
                    propuestas.push(mission.codigo);
                }
            } else if (mission.completed) {
                switch (mission.type) {
                    case 'mision':
                        realizadas.push(mission.codigo);
                        break;
                    case 'evento_obligatorio':
                        eventos.push(`Evento Obligatorio: ${mission.nombre}`);
                        break;
                    case 'evento_opcional': {
                        const match = mission.nombre.match(/^\[(.*?)\]/);
                        const subtype = match ? match[1] : 'Subtipo Desconocido';
                        eventos.push(`Evento Opcional: ${subtype}`);
                        break;
                    }
                    case 'aporte':
                        extras.push(`Aporte: ${mission.nombre}`);
                        break;
                    case 'egg':
                        extras.push(`Egg: ${mission.nombre}`);
                        break;
                    default:
                        break;
                }
            }
        });
        return { realizadas, propuestas, eventos, extras };
    }, [missionData]);

    const weekOptions = useMemo(() => {
        const options = [];
        for (let i = 1; i <= 15; i++) {
            options.push(<option key={i} value={i}>Semana {i}</option>);
        }
        return options;
    }, []);

    const categories = useMemo(() => Object.keys(missionData).sort(), [missionData]);

    // --- EVENT HANDLERS ---
    const handleSplashNavigate = useCallback((section: string) => {
        setShowSplash(false);

        // Allow DOM to update before scrolling
        setTimeout(() => {
            let targetRef;
            switch (section) {
                case 'add': targetRef = addMissionRef; break;
                case 'filter': targetRef = filterRef; break;
                case 'ges': targetRef = gesRef; break;
                case 'stats': targetRef = weeklyStatsRef; break;
                case 'categories': targetRef = categoriesRef; break;
                default: return;
            }
            if (targetRef.current) {
                targetRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }, 100);
    }, []);
    
    const handleAddMission = useCallback((missionFormData: MissionFormData) => {
        let finalCategory = '';
        let missionToAdd: Mission;
        const allMissions = Object.values(missionData).flat();

        const { type, semana = 0 } = missionFormData;

        if (type === 'mision' || type === 'automision') {
            const { codigo = '' } = missionFormData;
            const pointMatch = codigo.match(/\[\+(\d+)\]/);
            const points = pointMatch ? parseInt(pointMatch[1], 10) : 0;
            if (points === 0) {
                console.warn('Advertencia: No se pudo extraer el puntaje del código. Se asignarán 0 puntos.');
            }
            if (allMissions.some((m: Mission) => m.codigo.toLowerCase() === codigo.toLowerCase())) {
                console.error('Error: El "Código" de la tarea ya existe. Debe ser único.');
                return false;
            }
            const userCategoryInput = missionFormData.category || 'General';
            const existingCategory = Object.keys(missionData).find(cat => cat.toLowerCase() === userCategoryInput.toLowerCase());
            finalCategory = existingCategory || (userCategoryInput.charAt(0).toUpperCase() + userCategoryInput.slice(1));
            
            // FIX: Construct `missionToAdd` with all required properties from `Mission` type.
            missionToAdd = {
                type,
                semana,
                codigo,
                nombre: '',
                points,
                note: '',
                sentToGES: false,
                ...(type === 'automision' ? { status: { proposed: false, completed: false } } : { completed: false })
            };

        } else { // Eventos, Aportes, etc.
            const { nombre = 'Sin Nombre', points = 0, subtipo } = missionFormData;
            const slug = (str: string) => str.toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]+/g, '');
            let uniqueCodigo = `${slug(nombre)}-s${semana}`;
            let counter = 1;
            // FIX: Add explicit type for `m` to avoid property access error on unknown type.
            while (allMissions.some((m: Mission) => m.codigo === uniqueCodigo)) {
                uniqueCodigo = `${slug(nombre)}-s${semana}-${counter++}`;
            }

            let finalNombre = nombre;
            let finalNote = '';

            if (type === 'evento_obligatorio' || type === 'evento_opcional') {
                finalCategory = 'Eventos';
                if (type === 'evento_opcional' && subtipo) {
                    finalNombre = `[${subtipo.toUpperCase()}] ${nombre}`;
                }
                finalNote = `Software: ${missionFormData.category}`;
            } else {
                finalCategory = 'Extras';
            }

            missionToAdd = {
                codigo: uniqueCodigo,
                nombre: finalNombre,
                points,
                semana,
                type,
                note: finalNote,
                sentToGES: false,
                completed: false
            };
        }
        
        setMissionData(prevData => {
            const newData = {...prevData};
            const categoryMissions = newData[finalCategory] || [];
            if (!newData[finalCategory]) {
                newData[finalCategory] = [];
            }
            newData[finalCategory] = [...categoryMissions, missionToAdd];
            return newData;
        });
        
        setNewlyAddedMission(missionToAdd.codigo);
        setTimeout(() => setNewlyAddedMission(null), 700);

        return true;
    }, [missionData]);

    const handleUpdateMission = (originalCodigo: string, originalCategory: string, updatedMission: Mission, newCategory: string) => {
        const isDuplicateOnUpdate = Object.values(missionData)
            .flat()
            .some((m: Mission) => 
                m.codigo.toLowerCase() === updatedMission.codigo.toLowerCase() && 
                originalCodigo.toLowerCase() !== updatedMission.codigo.toLowerCase()
            );

        if (isDuplicateOnUpdate) {
            alert('Error: El "Código" de la tarea ya existe. Debe ser único.');
            return;
        }

        setMissionData(prevData => {
            const newData = { ...prevData };

            // Remove from original category
            const originalCategoryMissions = (newData[originalCategory] || []).filter(m => m.codigo !== originalCodigo);
            if (originalCategoryMissions.length === 0 && originalCategory !== newCategory) {
                 delete newData[originalCategory];
            } else {
                newData[originalCategory] = originalCategoryMissions;
            }

            // Add to new category
            const newCategoryMissions = [...(newData[newCategory] || []), updatedMission];
            newData[newCategory] = newCategoryMissions;
            
            return newData;
        });
        setEditingMission(null);
    };

    const handleMissionStatusChange = (mission: Mission, category: string, statusType: string) => {
        let missionJustCompleted = false;
        let missionJustProposed = false;

        const updatedMission = { ...mission };

        if (statusType === 'ges') {
            updatedMission.sentToGES = !mission.sentToGES;
        } else if (mission.type === 'automision' && mission.status) {
            const newStatus = { ...mission.status };
            if (statusType === 'completed') {
                if(!newStatus.completed) missionJustCompleted = true;
                newStatus.completed = !newStatus.completed;
            } else if (statusType === 'proposed') {
                 if(!newStatus.proposed) missionJustProposed = true;
                newStatus.proposed = !newStatus.proposed;
            }
            updatedMission.status = newStatus;
        } else if (mission.type !== 'automision' && statusType === 'completed') {
             if(!mission.completed) missionJustCompleted = true;
            updatedMission.completed = !mission.completed;
        }

        // Use the full update handler to be safe, though a simpler one could work here.
        handleUpdateMission(mission.codigo, category, updatedMission, category);

        if(missionJustCompleted || missionJustProposed) {
            setCelebratingMission({ codigo: mission.codigo, points: mission.points });
            setTimeout(() => setCelebratingMission(null), 1200);
        }
    };
    
    const handleDeleteMission = (codigo: string, category: string) => {
        setMissionData(prevData => {
            const newData = { ...prevData };
            // Ensure the category exists.
            if (!newData[category]) {
                return prevData;
            }
            
            const updatedMissions = newData[category].filter(m => m.codigo !== codigo);
    
            if (updatedMissions.length === 0 && !initialMissionData.hasOwnProperty(category)) {
                delete newData[category];
            } else {
                newData[category] = updatedMissions;
            }
    
            return newData;
        });
        setEditingMission(null);
    };
    
    const handleReset = () => {
        if (window.confirm('¿Seguro? Se borrará todo tu progreso.')) {
            localStorage.removeItem('missionProgressData');
            localStorage.removeItem('categoryCollapseStates');
            localStorage.removeItem('sectionCollapseStates');
            window.location.reload();
        }
    }


    return (
        <div className="max-w-7xl mx-auto">
            {showSplash && <SplashScreen onNavigate={handleSplashNavigate} />}

            <div style={{ opacity: showSplash ? 0 : 1, transition: 'opacity 0.5s ease-in' }}>
                {/* --- HEADER --- */}
                <header className="text-center mb-10">
                    <h1 className="mc-title">IODI</h1>
                    <p className="mt-2 text-lg text-slate-300">Panel de Misiones</p>
                    <div className="mt-6 inline-block">
                        <div className="mc-panel text-center">
                            <p className="text-sm font-medium text-gray-300 uppercase tracking-widest mc-font-pixel">Puntaje Total</p>
                            <p id="total-score" className="text-4xl text-white tracking-tighter mt-1">{stats.totalPoints}</p>
                            <div className="mc-hr my-4"></div>
                            <div id="stats-container" className="grid grid-cols-3 gap-4 sm:gap-6">
                                <StatCounter value={stats.completedMissions} total={stats.completedMissions + stats.completedAutoMissions} meta={META_HECHAS} label="Tareas Hechas" />
                                <StatCounter value={stats.proposedAutoMissions} total={stats.proposedAutoMissions} meta={META_PROPUESTAS} label="Autom. Propuestas" />
                                <StatCounter value={stats.completedAutoMissions} total={stats.completedMissions + stats.completedAutoMissions} meta={META_HECHAS} label="Autom. Hechas" />
                            </div>
                        </div>
                    </div>
                </header>

                {/* --- ADD MISSION FORM --- */}
                <div ref={addMissionRef}>
                    <MinecraftChatForm onAddMission={handleAddMission} />
                </div>

                {/* --- FILTER SECTION --- */}
                <div ref={filterRef}>
                    <FilterSection 
                        currentFilter={currentFilter} 
                        setCurrentFilter={setCurrentFilter} 
                        weekOptions={weekOptions} 
                        isCollapsed={sectionCollapseStates.filter} 
                        setCollapsed={() => setSectionCollapseStates(prev => ({...prev, filter: !prev.filter}))}
                    />
                </div>
                
                {/* --- WEEKLY STATS --- */}
                <div ref={weeklyStatsRef}>
                    <WeeklyStats 
                        missionData={missionData} 
                        isCollapsed={sectionCollapseStates.stats}
                        onToggleCollapse={() => setSectionCollapseStates(prev => ({...prev, stats: !prev.stats}))}
                    />
                </div>


                {/* --- GES SUMMARY --- */}
                <div ref={gesRef}>
                    <GesSummary 
                        realizadas={gesSummary.realizadas} 
                        propuestas={gesSummary.propuestas}
                        eventos={gesSummary.eventos}
                        extras={gesSummary.extras}
                        isCollapsed={sectionCollapseStates.ges}
                        onToggleCollapse={() => setSectionCollapseStates(prev => ({...prev, ges: !prev.ges}))}
                    />
                </div>

                {/* --- CATEGORIES CONTAINER --- */}
                <main ref={categoriesRef} id="categories-container" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                    {categories.map(category => (
                        <CategoryCard 
                            key={category} 
                            category={category} 
                            missions={missionData[category]} 
                            filter={currentFilter}
                            isCollapsed={categoryCollapseStates[category] || false}
                            onToggleCollapse={() => setCategoryCollapseStates(prev => ({...prev, [category]: !prev[category]}))}
                            onEditMission={(mission, category) => setEditingMission({mission, category})}
                            onStatusChange={handleMissionStatusChange}
                            celebratingMission={celebratingMission}
                            weekOptions={weekOptions}
                            newlyAddedMissionCode={newlyAddedMission}
                        />
                    ))}
                </main>

                {/* --- FOOTER --- */}
                <footer className="text-center mt-12">
                    <button onClick={handleReset} className="mc-button danger font-semibold">
                        Reiniciar Progreso
                    </button>
                </footer>
            </div>

            {/* --- EDIT MISSION MODAL --- */}
            {editingMission && (
                <EditMissionModal
                    missionData={editingMission}
                    categories={categories}
                    onClose={() => setEditingMission(null)}
                    onUpdate={handleUpdateMission}
                    onDelete={handleDeleteMission}
                    weekOptions={weekOptions}
                />
            )}
        </div>
    );
};

// --- SUB-COMPONENTS ---
const StatCounter: React.FC<{value: number, total: number, meta: number, label: string}> = ({ value, total, meta, label }) => {
    const colorClass = total < meta ? 'text-red-400' : 'text-green-400';
    return (
        <div className="text-center">
            <p className={`text-xl text-white ${colorClass}`}>{value}</p>
            <p className="text-xs text-slate-300 uppercase tracking-wider mt-1">{label}</p>
        </div>
    );
};

const FilterSection: React.FC<{currentFilter: { text: string; status: string; week: string; ges: string; }, setCurrentFilter: React.Dispatch<React.SetStateAction<{ text: string; status: string; week: string; ges: string; }>>, weekOptions: React.ReactElement[], isCollapsed: boolean, setCollapsed: (val: boolean) => void}> = ({currentFilter, setCurrentFilter, weekOptions, isCollapsed, setCollapsed}) => {
    
    const handleFilterChange = (type: string, value: string) => {
        setCurrentFilter(prev => ({...prev, [type]: value}));
    };

    // FIX: Made children optional to fix TypeScript error.
    const FilterButton = ({ filter, type, children }: {filter: string, type: 'status' | 'ges', children?: React.ReactNode}) => {
        const isActive = currentFilter[type] === filter;
        return (
            <button
                onClick={() => handleFilterChange(type, filter)}
                className={`mc-button text-sm font-medium py-1.5 px-3 ${isActive ? 'active' : ''}`}
            >
                {children}
            </button>
        );
    };

    return (
        <section className="mb-8 fade-in mc-panel">
            <div id="filter-header" className="flex justify-between items-center cursor-pointer" onClick={() => setCollapsed(!isCollapsed)}>
                <h2 className="text-xl">Filtrar Tareas</h2>
                <button className="text-slate-400 hover:text-white">
                    {isCollapsed ? <i className="fas fa-chevron-down text-lg"></i> : <i className="fas fa-chevron-up text-lg"></i>}
                </button>
            </div>
            {!isCollapsed && (
                <div id="filter-content" className="mt-4 pt-4">
                     <div className="mc-hr mb-4 -mt-1"></div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                        <div>
                            <label htmlFor="search-input" className="block text-sm font-medium text-slate-300 mb-2">Buscar</label>
                            <input type="text" id="search-input" placeholder="Buscar tarea..." value={currentFilter.text} onChange={(e) => handleFilterChange('text', e.target.value)} className="mc-input" />
                        </div>
                        <div>
                            <label htmlFor="filter-week" className="block text-sm font-medium text-slate-300 mb-2">Semana</label>
                            <select id="filter-week" name="filter-week" value={currentFilter.week} onChange={(e) => handleFilterChange('week', e.target.value)} className="mc-select h-[46px]">
                                <option value="all">Todas</option>
                                {weekOptions}
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-300 mb-2">Estado</label>
                            <div className="flex flex-wrap gap-2">
                                <FilterButton filter="all" type="status">Todas</FilterButton>
                                <FilterButton filter="completed" type="status">Realizadas</FilterButton>
                                <FilterButton filter="pending" type="status">Pendientes</FilterButton>
                                <FilterButton filter="proposed" type="status">Propuestas</FilterButton>
                            </div>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-300 mb-2">GES</label>
                            <div className="flex flex-wrap gap-2">
                                <FilterButton filter="all" type="ges">Todos</FilterButton>
                                <FilterButton filter="sent" type="ges">Enviados</FilterButton>
                                <FilterButton filter="not-sent" type="ges">No Enviados</FilterButton>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </section>
    );
};

const GesSummary: React.FC<{
    realizadas: string[], 
    propuestas: string[],
    eventos: string[],
    extras: string[],
    isCollapsed: boolean,
    onToggleCollapse: () => void
}> = ({ realizadas, propuestas, eventos, extras, isCollapsed, onToggleCollapse }) => {
    const copyRealizadasBtnRef = useRef<HTMLButtonElement>(null);
    const copyPropuestasBtnRef = useRef<HTMLButtonElement>(null);
    const copyEventosBtnRef = useRef<HTMLButtonElement>(null);
    const copyExtrasBtnRef = useRef<HTMLButtonElement>(null);
    
    return (
        <section id="ges-summary-card" className="mb-8 fade-in mc-panel">
            <div className="flex justify-between items-center cursor-pointer" onClick={onToggleCollapse}>
                 <div className="flex items-center gap-4">
                    <h2 className="text-xl">Enviar al GES</h2>
                    <i className="fas fa-paper-plane text-white text-xl"></i>
                 </div>
                <button className="text-slate-400 hover:text-white">
                    {isCollapsed ? <i className="fas fa-chevron-down text-lg"></i> : <i className="fas fa-chevron-up text-lg"></i>}
                </button>
            </div>
            {!isCollapsed && (
                <>
                    <div className="mc-hr mt-4 mb-4"></div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                            <div className="flex justify-between items-center mb-2">
                                <h4 className="text-lg">Realizadas</h4>
                                <button ref={copyRealizadasBtnRef} onClick={() => copyRealizadasBtnRef.current && copyTextToClipboard(realizadas.join('; '), copyRealizadasBtnRef.current)} className="mc-button text-xs font-medium">
                                    <i className="fas fa-copy"></i> Copiar
                                </button>
                            </div>
                            <div className="mc-input text-slate-300 text-sm font-mono p-3 min-h-[46px]">
                                {realizadas.length > 0 ? realizadas.join('; ') : <span className="text-gray-500 italic">Nada para enviar</span>}
                            </div>
                        </div>
                        <div>
                            <div className="flex justify-between items-center mb-2">
                                <h4 className="text-lg">Propuestas</h4>
                                <button ref={copyPropuestasBtnRef} onClick={() => copyPropuestasBtnRef.current && copyTextToClipboard(propuestas.join('; '), copyPropuestasBtnRef.current)} className="mc-button text-xs font-medium">
                                   <i className="fas fa-copy"></i> Copiar
                                </button>
                            </div>
                            <div className="mc-input text-slate-300 text-sm font-mono p-3 min-h-[46px]">
                                 {propuestas.length > 0 ? propuestas.join('; ') : <span className="text-gray-500 italic">Nada para enviar</span>}
                            </div>
                        </div>
                    </div>
                    {(eventos.length > 0 || extras.length > 0) && (
                        <>
                            <div className="mc-hr my-6"></div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <div className="flex justify-between items-center mb-2">
                                        <h4 className="text-lg">Eventos</h4>
                                        <button ref={copyEventosBtnRef} onClick={() => copyEventosBtnRef.current && copyTextToClipboard(eventos.join('; '), copyEventosBtnRef.current)} className="mc-button text-xs font-medium">
                                            <i className="fas fa-copy"></i> Copiar
                                        </button>
                                    </div>
                                    <div className="mc-input text-slate-300 text-sm font-mono p-3 min-h-[46px]">
                                        {eventos.length > 0 ? eventos.join('; ') : <span className="text-gray-500 italic">Nada para enviar</span>}
                                    </div>
                                </div>
                                <div>
                                    <div className="flex justify-between items-center mb-2">
                                        <h4 className="text-lg">Extras</h4>
                                        <button ref={copyExtrasBtnRef} onClick={() => copyExtrasBtnRef.current && copyTextToClipboard(extras.join('; '), copyExtrasBtnRef.current)} className="mc-button text-xs font-medium">
                                           <i className="fas fa-copy"></i> Copiar
                                        </button>
                                    </div>
                                    <div className="mc-input text-slate-300 text-sm font-mono p-3 min-h-[46px]">
                                         {extras.length > 0 ? extras.join('; ') : <span className="text-gray-500 italic">Nada para enviar</span>}
                                    </div>
                                </div>
                            </div>
                        </>
                    )}
                </>
            )}
        </section>
    );
};

const WeeklyStats: React.FC<{ 
    missionData: MissionData,
    isCollapsed: boolean,
    onToggleCollapse: () => void
}> = ({ missionData, isCollapsed, onToggleCollapse }) => {
    const weeklyActivity = useMemo(() => {
        const stats: Record<number, number> = {};
        for (let i = 1; i <= 15; i++) {
            stats[i] = 0;
        }

        // FIX: Explicitly type the 'mission' parameter to correct type inference issues.
        Object.values(missionData).flat().forEach((mission: Mission) => {
            const isCompleted = (mission.type !== 'automision' && mission.completed) || (mission.type === 'automision' && mission.status?.completed);
            const isProposed = mission.type === 'automision' && mission.status?.proposed;
            if (isCompleted || isProposed) {
                // FIX: Using Number() is a safer way to convert 'semana' which might be a string from localStorage, resolving potential type errors.
                const weekNumber = Number(mission.semana);
                if (!isNaN(weekNumber)) {
                    stats[weekNumber] = (stats[weekNumber] || 0) + 1;
                }
            }
        });

        return stats;
    }, [missionData]);

    // FIX: The result of Object.values on a Record with numeric keys can be inferred
    // as `unknown[]` by TypeScript. Explicitly mapping values to Number ensures
    // all arguments to Math.max are numeric, preventing a type error.
    const maxActivity = Math.max(1, ...Object.values(weeklyActivity).map(Number));

    return (
        <section className="mb-8 fade-in mc-panel">
             <div className="flex justify-between items-center cursor-pointer" onClick={onToggleCollapse}>
                <h2 className="text-xl">Estadística Semanal</h2>
                <button className="text-slate-400 hover:text-white">
                    {isCollapsed ? <i className="fas fa-chevron-down text-lg"></i> : <i className="fas fa-chevron-up text-lg"></i>}
                </button>
            </div>
            {!isCollapsed && (
                <>
                    <div className="mc-hr mt-4 mb-6"></div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                        {Object.entries(weeklyActivity).map(([week, count]) => (
                            <div key={week} className="text-center p-3 bg-black/30">
                                <p className="text-sm text-slate-300 uppercase">Semana {week}</p>
                                <p className="text-2xl text-white font-bold my-2">{count}</p>
                                <div className="h-4 bg-gray-700 w-full border border-black">
                                     <div 
                                        className="h-full bg-green-500" 
                                        style={{ width: `${(count / maxActivity) * 100}%` }}
                                     ></div>
                                </div>
                            </div>
                        ))}
                    </div>
                </>
            )}
        </section>
    );
};

const CategoryCard: React.FC<{
    category: string, 
    missions: Mission[], 
    filter: { text: string; status: string; week: string; ges: string; }, 
    isCollapsed: boolean, 
    onToggleCollapse: () => void, 
    onEditMission: (mission: Mission, category: string) => void,
    onStatusChange: (mission: Mission, category: string, statusType: string) => void, 
    celebratingMission: { codigo: string; points: number; } | null, 
    weekOptions: React.ReactElement[],
    newlyAddedMissionCode: string | null
}> = ({category, missions, filter, isCollapsed, onToggleCollapse, onEditMission, onStatusChange, celebratingMission, weekOptions, newlyAddedMissionCode}) => {
    
    const filteredMissions = useMemo(() => {
        return missions.filter((mission: Mission) => {
            const searchText = filter.text.toLowerCase();
            const matchesText = mission.codigo.toLowerCase().includes(searchText) || (mission.nombre && mission.nombre.toLowerCase().includes(searchText));
            
            let matchesStatus = true;
            if (filter.status === 'completed') matchesStatus = (mission.type === 'mision' && mission.completed) || (mission.type === 'automision' && mission.status?.completed) || (mission.type !== 'mision' && mission.type !== 'automision' && mission.completed);
            else if (filter.status === 'pending') matchesStatus = (mission.type === 'mision' && !mission.completed) || (mission.type === 'automision' && !mission.status?.completed) || (mission.type !== 'mision' && mission.type !== 'automision' && !mission.completed);
            else if (filter.status === 'proposed') matchesStatus = mission.type === 'automision' && mission.status?.proposed;
            
            // FIX: Use parseInt for safer string-to-number conversion and strict equality check.
            const matchesWeek = filter.week === 'all' || Number(mission.semana) === parseInt(filter.week, 10);
            const matchesGES = filter.ges === 'all' || (filter.ges === 'sent' && mission.sentToGES) || (filter.ges === 'not-sent' && !mission.sentToGES);

            return matchesText && matchesStatus && matchesWeek && matchesGES;
        // FIX: Wrap `semana` properties with Number() to prevent type errors if the value is a string from localStorage.
        }).sort((a: Mission, b: Mission) => Number(a.semana) - Number(b.semana));
    }, [missions, filter]);
    
    return (
        <div className="mc-panel flex flex-col">
            <div className="flex justify-between items-center mb-4 cursor-pointer" onClick={onToggleCollapse}>
                <h2 className="text-xl">{category}</h2>
                <button className="text-slate-400 hover:text-white">
                    {isCollapsed ? <i className="fas fa-chevron-down text-lg"></i> : <i className="fas fa-chevron-up text-lg"></i>}
                </button>
            </div>
            {!isCollapsed && <div className="mc-hr -mt-2 mb-4"></div>}
            {!isCollapsed && (
                <ul className="space-y-4 max-h-96 overflow-y-auto pr-2 flex-grow">
                    {filteredMissions.length > 0 ? (
                        filteredMissions.map(mission => (
                            <MissionItem 
                                key={mission.codigo} 
                                mission={mission} 
                                category={category} 
                                onEdit={onEditMission}
                                onStatusChange={onStatusChange}
                                isCelebrating={celebratingMission?.codigo === mission.codigo}
                                points={celebratingMission?.points}
                                weekOptions={weekOptions}
                                isNewlyAdded={newlyAddedMissionCode === mission.codigo}
                            />
                        ))
                    ) : (
                        <p className="text-slate-500 italic py-2">No hay tareas que coincidan con el filtro.</p>
                    )}
                </ul>
            )}
        </div>
    );
};

const getMissionIcon = (type: MissionType) => {
    switch(type) {
        case 'mision': return 'fas fa-book text-green-400';
        case 'automision': return 'fas fa-lightbulb text-yellow-400';
        case 'evento_obligatorio': return 'fas fa-calendar-check text-blue-400';
        case 'evento_opcional': return 'fas fa-calendar-plus text-cyan-400';
        case 'aporte': return 'fas fa-hands-helping text-purple-400';
        case 'egg': return 'fas fa-egg text-pink-400';
        case 'contribucion': return 'fas fa-puzzle-piece text-orange-400';
        default: return 'fas fa-question-circle text-gray-400';
    }
};

const MissionItem: React.FC<{
    mission: Mission, 
    category: string,
    onEdit: (mission: Mission, category: string) => void,
    onStatusChange: (mission: Mission, category: string, statusType: string) => void, 
    isCelebrating: boolean, 
    points: number | undefined, 
    weekOptions: React.ReactElement[],
    isNewlyAdded: boolean
}> = ({mission, category, onEdit, onStatusChange, isCelebrating, points, weekOptions, isNewlyAdded}) => {
    const [isNoteVisible, setNoteVisible] = useState(false);
    
    const missionIconClass = getMissionIcon(mission.type);
    
    const isCodeBased = mission.type === 'mision' || mission.type === 'automision';
    const mainText = isCodeBased ? mission.codigo : mission.nombre;
    const subText = isCodeBased && mission.nombre ? `(${mission.nombre})` : '';


    const StatusButton = ({ type, isSet, children }: {type: string, isSet: boolean, children?: React.ReactNode}) => {
        const getButtonColorClass = () => {
            if (type === 'ges' && isSet) return 'ges-sent';
            if (type === 'completed' && isSet) return 'completed';
            if (type === 'proposed' && isSet) return 'proposed';
            return 'pending';
        };
        return <button onClick={() => onStatusChange(mission, category, type)} className={`mc-button text-xs font-bold ${getButtonColorClass()}`}>{children}</button>
    };

    return (
        <li className={`mc-mission-item group ${isCelebrating ? 'mission-completed-glow' : ''} ${isNewlyAdded ? 'mission-added-animation' : ''}`}>
             {isCelebrating && <Confetti />}
             {isCelebrating && <span className="points-celebration text-yellow-300 font-bold text-lg">+{points}</span>}
            <div className="absolute top-3 right-3 flex gap-3 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                <button onClick={() => setNoteVisible(!isNoteVisible)} className={`transition-colors duration-200 ${mission.note ? 'text-yellow-400 hover:text-yellow-300' : 'text-slate-500 hover:text-slate-300'}`}>
                    <i className="fas fa-note-sticky"></i>
                </button>
                <button onClick={() => onEdit(mission, category)} className="text-slate-500 hover:text-blue-400 transition-colors duration-300">
                    <i className="fas fa-pencil-alt text-base"></i>
                </button>
            </div>
            <div className="pr-14">
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <i className={missionIconClass}></i>
                    <span className="font-semibold text-white leading-tight block">{mainText}</span>
                    {subText && <span className="text-slate-400 ml-2">{subText}</span>}
                </div>
                <div className="flex items-center gap-3 mt-1">
                    <span className="text-yellow-400 text-sm font-medium">+{mission.points} pts</span>
                    <span className="text-slate-500 text-sm">Semana {mission.semana}</span>
                </div>
                {isNoteVisible && (
                    <div className="mt-3">
                        <p className="mc-input text-sm !bg-black/20 whitespace-pre-wrap min-h-[46px]">
                            {mission.note ? mission.note : <span className="text-slate-500 italic">No hay notas. Usa el lápiz para editar.</span>}
                        </p>
                    </div>
                )}
                <div className="flex flex-wrap gap-2 mt-4">
                    {mission.type === 'automision' ? (
                        <>
                            <StatusButton type="proposed" isSet={!!mission.status?.proposed}>
                                <i className={`fas ${mission.status?.proposed ? 'fa-check-square' : 'fa-square'} mr-2`}></i>
                                Propuesta
                            </StatusButton>
                            <StatusButton type="completed" isSet={!!mission.status?.completed}>
                                <i className={`fas ${mission.status?.completed ? 'fa-check-square' : 'fa-square'} mr-2`}></i>
                                Realizada
                            </StatusButton>
                        </>
                    ) : (
                        <StatusButton type="completed" isSet={!!mission.completed}>
                            <i className={`fas ${mission.completed ? 'fa-check-square' : 'fa-square'} mr-2`}></i>
                            Realizada
                        </StatusButton>
                    )}
                    <StatusButton type="ges" isSet={mission.sentToGES}>
                        <i className={`fas ${mission.sentToGES ? 'fa-check-square' : 'fa-square'} mr-2`}></i>
                        Enviada al GES
                    </StatusButton>
                </div>
            </div>
        </li>
    );
};

const EditMissionModal: React.FC<{
    missionData: { mission: Mission; category: string },
    categories: string[],
    onClose: () => void,
    onUpdate: (originalCodigo: string, originalCategory: string, updatedMission: Mission, newCategory: string) => void,
    onDelete: (codigo: string, category: string) => void,
    weekOptions: React.ReactElement[]
}> = ({ missionData: { mission, category }, categories, onClose, onUpdate, onDelete, weekOptions }) => {
    const [formData, setFormData] = useState({ ...mission, category });
    
    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        // FIX: Error on line 697. Ensure numeric form fields are stored as numbers to prevent type errors.
        // The previous logic incorrectly handled the 'semana' field as a string and was not type-safe.
        if (name === 'points' || name === 'semana') {
            // FIX: Using parseInt with a fallback to 0 ensures the value is always a number, preventing type errors.
            const numericValue = parseInt(value, 10);
            setFormData(prev => ({...prev, [name]: isNaN(numericValue) ? 0 : numericValue}));
        } else {
            setFormData(prev => ({...prev, [name]: value}));
        }
    };

    const handleUpdate = () => {
        const { category: newCategory, ...updatedMissionData } = formData;
        onUpdate(mission.codigo, category, updatedMissionData as Mission, newCategory);
        onClose();
    };

    const handleDelete = () => {
        if (window.confirm(`¿Seguro que quieres eliminar la tarea "${mission.codigo || mission.nombre}"?`)) {
            onDelete(mission.codigo, category);
        }
    };
    
    return (
        <div className="mc-modal-overlay fade-in" onClick={onClose}>
            <div className="mc-modal-content" onClick={(e) => e.stopPropagation()}>
                <h3 className="text-lg mb-4">Editar Tarea</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                     <div>
                        <label htmlFor="edit-codigo" className="block text-sm font-medium text-slate-300 mb-2">Código</label>
                        <input type="text" id="edit-codigo" name="codigo" value={formData.codigo} onChange={handleChange} className="mc-input" />
                    </div>
                     <div>
                        <label htmlFor="edit-nombre" className="block text-sm font-medium text-slate-300 mb-2">Nombre</label>
                        <input type="text" id="edit-nombre" name="nombre" value={formData.nombre} onChange={handleChange} className="mc-input" />
                    </div>
                     <div>
                        <label htmlFor="edit-points" className="block text-sm font-medium text-slate-300 mb-2">Puntos</label>
                        <input type="number" id="edit-points" name="points" value={formData.points} onChange={handleChange} className="mc-input" />
                    </div>
                     <div>
                        <label htmlFor="edit-semana" className="block text-sm font-medium text-slate-300 mb-2">Semana</label>
                        <select id="edit-semana" name="semana" value={formData.semana} onChange={handleChange} className="mc-select h-[46px]">
                            {weekOptions}
                        </select>
                    </div>
                    <div className="sm:col-span-2">
                        <label htmlFor="edit-category" className="block text-sm font-medium text-slate-300 mb-2">Categoría</label>
                        <select id="edit-category" name="category" value={formData.category} onChange={handleChange} className="mc-select h-[46px]">
                            {categories.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                        </select>
                    </div>
                    <div className="sm:col-span-2">
                         <label htmlFor="edit-note" className="block text-sm font-medium text-slate-300 mb-2">Notas</label>
                         <textarea id="edit-note" name="note" value={formData.note} onChange={handleChange} className="mc-input" rows={3}></textarea>
                    </div>
                </div>
                 <div className="flex justify-between items-center mt-6">
                    <button onClick={handleDelete} className="mc-button danger">
                        <i className="fas fa-trash-alt mr-2"></i>Eliminar Tarea
                    </button>
                    <div className="flex gap-2">
                        <button onClick={onClose} className="mc-button">Cancelar</button>
                        <button onClick={handleUpdate} className="mc-button primary">Guardar</button>
                    </div>
                </div>
            </div>
        </div>
    );
};

const Confetti: React.FC = () => {
    const particles = useMemo(() => {
        const items = [];
        const colors = ['#f44336', '#e91e63', '#9c27b0', '#673ab7', '#3f51b5', '#2196f3', '#03a9f4', '#00bcd4', '#009688', '#4caf50', '#8bc34a', '#cddc39', '#ffeb3b', '#ffc107', '#ff9800', '#ff5722'];
        for (let i = 0; i < 30; i++) {
            // FIX: An arithmetic operation was causing a type error.
            // Math.random() already returns a number, so redundant `Number()` casts were removed for clarity.
            // The explicit type annotations are kept to prevent subtle type inference issues.
            const duration: number = (2 + Math.random()) * 2;
            const delay: number = Math.random() * 2;
            const left: number = Math.random() * 100;
            const colorIndex: number = Math.floor(Math.random() * colors.length);
            items.push({
                id: i,
                style: {
                    left: `${left}%`,
                    backgroundColor: colors[colorIndex],
                    animationDelay: `${delay}s`,
                    animationDuration: `${duration}s`,
                }
            });
        }
        return items;
    }, []);

    return (
        <div className="confetti-container">
            {particles.map(p => (
                <div key={p.id} className="confetti-particle" style={p.style}></div>
            ))}
        </div>
    );
};

export default App;
