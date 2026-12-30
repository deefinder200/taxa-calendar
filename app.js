// ============================================
// OBSERVATION CALENDAR APPLICATION
// ============================================

const APP = {};

// Raw observation data in yyyy-mm-dd hh:mm:ss format
APP.rawData = [];
APP.username = ''; // Default iNaturalist Username
APP.taxaId = ''; // Default Taxa
APP.currentYear = 2026;
APP.minYear = 2026;
APP.maxYear = 2026;
APP.taxaDebounceTimer = null; // Timer for debouncing taxa autocomplete requests

// Fetch observations from iNaturalist API
APP.fetchObservations = async () => {
    try {
        APP.showLoadingModal();

        const username = APP.username;
        const taxaId = APP.taxaId;

        // Build API parameters as specified in README
        const params = [
            `user_id=${username}`,
            `taxon_id=${taxaId}`,
            "order=desc",
            "order_by=created_at",
            "fields=observed_on_details",
            "user_after=1y",
            "user_before=2027-01-01",
            "per_page=200"
        ];

        let allObservations = [];
        let page = 1;
        let hasMorePages = true;

        // Fetch all pages of observations
        while (hasMorePages) {
            const url = `https://api.inaturalist.org/v2/observations?${params.join('&')}&page=${page}`;

            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`API request failed with status ${response.status}`);
            }

            const data = await response.json();
            const observations = data.results || [];

            if (observations.length === 0) {
                hasMorePages = false;
            } else {
                allObservations = allObservations.concat(observations);
                page++;
            }
        }

        // Convert API observations to our format: "yyyy-mm-dd hh:mm:ss"
        APP.rawData = allObservations.map(obs => {
            const { observed_on_details } = obs;

            if (!observed_on_details) return null;

            const year = observed_on_details.year;
            const month = String(observed_on_details.month).padStart(2, '0');
            const day = String(observed_on_details.day).padStart(2, '0');
            const hour = String(observed_on_details.hour || 0).padStart(2, '0');

            return `${year}-${month}-${day} ${hour}:00:00`;
        }).filter(entry => entry !== null);

        APP.hideLoadingModal();
        APP.processData();
        APP.initYearRange();
        APP.renderCalendar();
        APP.setupEventListeners();

    } catch (error) {
        APP.hideLoadingModal();
        console.error('Error fetching observations:', error);
        // Show error message to user
        const container = document.querySelector('.app-container');
        container.innerHTML = '<div style="padding: 20px; text-align: center; color: red;">Error loading data. Please try again later.</div>';
    }
};

// Fetch taxa from iNaturalist API autocomplete
APP.fetchTaxaAutocomplete = async (query) => {
    if (!query || query.length < 2) {
        APP.hideTaxaAutocomplete();
        return;
    }

    try {
        const url = `https://api.inaturalist.org/v2/taxa/autocomplete?q=${encodeURIComponent(query)}&fields=id,name,english_common_name`;
        const response = await fetch(url);
        if (!response.ok) throw new Error('Taxa fetch failed');

        const data = await response.json();
        const results = data.results || [];

        APP.displayTaxaAutocomplete(results);
    } catch (error) {
        console.error('Error fetching taxa:', error);
    }
};

// Display taxa autocomplete results
APP.displayTaxaAutocomplete = (results) => {
    const container = document.getElementById('taxaAutocomplete');
    container.innerHTML = '';

    if (results.length === 0) {
        APP.hideTaxaAutocomplete();
        return;
    }

    results.forEach(taxa => {
        const item = document.createElement('div');
        item.className = 'taxa-item';
        // Display as "english_common_name (name)" or just "name" if no common name
        const displayText = taxa.english_common_name ? `${taxa.english_common_name} (${taxa.name})` : taxa.name;
        item.textContent = displayText;
        item.addEventListener('click', () => APP.selectTaxa(taxa));
        container.appendChild(item);
    });

    container.classList.add('show');
};

// Select a taxa from autocomplete
APP.selectTaxa = (taxa) => {
    // Display as "english_common_name (name)" or just "name" if no common name
    const displayText = taxa.english_common_name ? `${taxa.english_common_name} (${taxa.name})` : taxa.name;
    document.getElementById('taxaInput').value = displayText;
    document.getElementById('taxaId').value = taxa.id;
    APP.hideTaxaAutocomplete();
    APP.loadObservations();
};

// Hide taxa autocomplete
APP.hideTaxaAutocomplete = () => {
    document.getElementById('taxaAutocomplete').classList.remove('show');
};

// Load observations with current settings
APP.loadObservations = () => {
    APP.username = document.getElementById('usernameInput').value || 'deefinder200';
    APP.taxaId = document.getElementById('taxaId').value || '144351';
    APP.fetchObservations();
};

// Show loading modal
APP.showLoadingModal = () => {
    const modal = document.getElementById('loadingModal');
    modal.classList.add('show');
};

// Hide loading modal
APP.hideLoadingModal = () => {
    const modal = document.getElementById('loadingModal');
    modal.classList.remove('show');
};

// Process raw data into structured format
APP.processData = () => {
    APP.dateToHourly = {}; // "YYYY-MM-DD" -> [0-23 hourly counts]
    APP.monthToDaily = {}; // "YYYY-MM" -> total count

    APP.rawData.forEach(entry => {
        const [date, time] = entry.split(' ');
        const hour = parseInt(time.split(':')[0]);

        if (!APP.dateToHourly[date]) {
            APP.dateToHourly[date] = new Array(24).fill(0);
        }
        APP.dateToHourly[date][hour]++;

        const yearMonth = date.substring(0, 7);
        if (!APP.monthToDaily[yearMonth]) {
            APP.monthToDaily[yearMonth] = 0;
        }
        APP.monthToDaily[yearMonth]++;
    });
};

// Calculate min and max years from data
APP.calculateYearRange = () => {
    const years = Object.keys(APP.dateToHourly)
        .map(date => parseInt(date.split('-')[0]))
        .sort((a, b) => a - b);

    if (years.length === 0) {
        APP.minYear = 2026;
        APP.maxYear = 2026;
    } else {
        APP.minYear = years[0];
        APP.maxYear = years[years.length - 1];
    }
};

// Get latest year from data
APP.getLatestYear = () => {
    APP.calculateYearRange();
    return APP.maxYear;
};

// Get intensity level (0-5) for a count
APP.getIntensity = (count) => {
    if (count === 0) return 0;
    if (count <= 4) return 1;
    if (count <= 9) return 2;
    if (count <= 19) return 3;
    if (count <= 29) return 4;
    return 5;
};

// Get intensity level for HOUR graph (6 levels including 5-9)
APP.getHourIntensity = (count) => {
    if (count === 0) return 0;
    if (count <= 4) return 1;
    if (count <= 9) return 2;   // 5-9 range
    if (count <= 19) return 3;
    if (count <= 29) return 4;
    return 5;
};

// Get CSS class for intensity
APP.getIntensityClass = (count) => `intensity-${APP.getIntensity(count)}`;

// Get color for hour graph slice (uses different intensity levels)
APP.getSliceColor = (count) => {
    const colors = [
        '#ffffff', // 0: white
        '#e6f2f7', // 1-4: light
        '#b3d9e8', // 5-9: light-medium
        '#7db5d0', // 10-19: medium
        '#4a8cb0', // 20-29: medium-dark
        '#2d6a8f'  // 30+: dark
    ];
    return colors[APP.getHourIntensity(count)];
};

// Initialize year range and set current year
APP.initYearRange = () => {
    const latestYear = APP.getLatestYear();
    APP.currentYear = latestYear;
    APP.updateYearDisplay();
};

// Setup event listeners
APP.setupEventListeners = () => {
    const usernameInput = document.getElementById('usernameInput');
    const taxaInput = document.getElementById('taxaInput');

    document.getElementById('prevYearBtn').addEventListener('click', () => {
        if (APP.currentYear > APP.minYear) {
            APP.currentYear--;
            APP.updateYearDisplay();
            APP.renderCalendar();
        }
    });

    document.getElementById('nextYearBtn').addEventListener('click', () => {
        if (APP.currentYear < APP.maxYear) {
            APP.currentYear++;
            APP.updateYearDisplay();
            APP.renderCalendar();
        }
    });

    usernameInput.addEventListener('change', () => {
        APP.loadObservations();
    });

    taxaInput.addEventListener('input', (e) => {
        // Clear previous debounce timer
        if (APP.taxaDebounceTimer) {
            clearTimeout(APP.taxaDebounceTimer);
        }
        // Set new timer: wait 0.5 seconds before fetching
        APP.taxaDebounceTimer = setTimeout(() => {
            APP.fetchTaxaAutocomplete(e.target.value);
        }, 500);
    });

    taxaInput.addEventListener('blur', () => {
        setTimeout(() => APP.hideTaxaAutocomplete(), 200);
    });

    document.addEventListener('click', (e) => {
        if (e.target !== taxaInput && !document.getElementById('taxaAutocomplete').contains(e.target)) {
            APP.hideTaxaAutocomplete();
        }
    });

    document.getElementById('closeModal').addEventListener('click', APP.closeDayView);

    // Close modal when clicking on the overlay (outside the modal content)
    document.getElementById('modalOverlay').addEventListener('click', APP.closeDayView);
};

// Update year display and nav labels
APP.updateYearDisplay = () => {
    document.getElementById('currentYear').textContent = APP.currentYear;
    document.getElementById('prevYear').textContent = APP.currentYear - 1;
    document.getElementById('nextYear').textContent = APP.currentYear + 1;

    // Show/hide nav buttons based on year range
    const prevBtn = document.getElementById('prevYearBtn');
    const nextBtn = document.getElementById('nextYearBtn');

    prevBtn.style.visibility = APP.currentYear > APP.minYear ? 'visible' : 'hidden';
    nextBtn.style.visibility = APP.currentYear < APP.maxYear ? 'visible' : 'hidden';
};

// Render all 12 month cards
APP.renderCalendar = () => {
    const grid = document.getElementById('calendarGrid');
    grid.innerHTML = '';

    for (let month = 0; month < 12; month++) {
        const card = APP.createMonthCard(APP.currentYear, month);
        grid.appendChild(card);
    }
};

// Create a single month card
APP.createMonthCard = (year, month) => {
    const card = document.createElement('div');
    card.className = 'month-card';

    const monthNames = [
        'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
        'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'
    ];

    // Month header
    const header = document.createElement('div');
    header.className = 'month-header';
    header.textContent = monthNames[month];
    card.appendChild(header);

    // Weekday row
    const weekdayRow = document.createElement('div');
    weekdayRow.className = 'weekday-row';
    ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].forEach(day => {
        const cell = document.createElement('div');
        cell.className = 'weekday';
        cell.textContent = day;
        weekdayRow.appendChild(cell);
    });
    card.appendChild(weekdayRow);

    // Date grid
    const grid = document.createElement('div');
    grid.className = 'date-grid';

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    // Previous month's filler days
    for (let i = firstDay - 1; i >= 0; i--) {
        const cell = document.createElement('div');
        cell.className = 'date-cell other-month';
        cell.textContent = daysInPrevMonth - i;
        grid.appendChild(cell);
    }

    // Current month's days
    for (let day = 1; day <= daysInMonth; day++) {
        const dateStr = `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const total = APP.dateToHourly[dateStr] ? APP.dateToHourly[dateStr].reduce((a, b) => a + b, 0) : 0;

        const cell = document.createElement('div');
        cell.className = `date-cell ${APP.getIntensityClass(total)}`;
        cell.textContent = day;

        if (total > 0) {
            cell.addEventListener('mouseenter', (e) => APP.showTooltip(e, dateStr, total));
            cell.addEventListener('mousemove', (e) => APP.updateTooltipPos(e));
            cell.addEventListener('mouseleave', () => APP.hideTooltip());
            cell.addEventListener('click', () => APP.openDayView(dateStr));
        }

        grid.appendChild(cell);
    }

    // Next month's filler days
    const cellsCount = firstDay + daysInMonth;
    const remainingCells = cellsCount % 7 === 0 ? 0 : 7 - (cellsCount % 7);
    for (let i = 1; i <= remainingCells; i++) {
        const cell = document.createElement('div');
        cell.className = 'date-cell other-month';
        cell.textContent = i;
        grid.appendChild(cell);
    }

    card.appendChild(grid);
    return card;
};

// Tooltip functions
APP.showTooltip = (e, dateStr, total) => {
    const tooltip = document.getElementById('tooltip');
    const date = new Date(dateStr);
    const monthName = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    tooltip.innerHTML = `${monthName}<br>${total} observation${total !== 1 ? 's' : ''}`;
    tooltip.classList.add('show');
    APP.updateTooltipPos(e);
};

APP.updateTooltipPos = (e) => {
    const tooltip = document.getElementById('tooltip');
    let x = e.clientX + 10;
    let y = e.clientY + 10;

    const rect = tooltip.getBoundingClientRect();
    if (x + rect.width > window.innerWidth) x = e.clientX - rect.width - 10;
    if (y + rect.height > window.innerHeight) y = e.clientY - rect.height - 10;

    tooltip.style.left = x + 'px';
    tooltip.style.top = y + 'px';
};

APP.hideTooltip = () => {
    document.getElementById('tooltip').classList.remove('show');
};

// Show tooltip for hour slice hover
APP.showHourTooltip = (e, hour, count) => {
    const tooltip = document.getElementById('tooltip');
    const hourStr = hour === 0 ? '12am' : hour < 12 ? `${hour}am` : hour === 12 ? '12pm' : `${hour - 12}pm`;

    tooltip.innerHTML = `${hourStr}<br>${count} observation${count !== 1 ? 's' : ''}`;
    tooltip.classList.add('show');
    APP.updateTooltipPos(e);
};

// Open day view modal
APP.openDayView = (dateStr) => {
    const modal = document.getElementById('dayViewModal');
    const title = document.getElementById('dayViewTitle');
    const date = new Date(dateStr);
    const dateFormatted = date.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

    title.textContent = dateFormatted;

    APP.drawCircleChart(dateStr);
    modal.classList.add('show');
};

APP.closeDayView = () => {
    document.getElementById('dayViewModal').classList.remove('show');
};

// Draw circle chart for a specific day
APP.drawCircleChart = (dateStr) => {
    const svg = document.getElementById('circleChart');
    svg.innerHTML = '';

    const hourly = APP.dateToHourly[dateStr] || new Array(24).fill(0);
    const totalCount = hourly.reduce((a, b) => a + b, 0);

    document.getElementById('totalCount').textContent = totalCount;

    const cx = 140, cy = 140;
    const minRadius = 35, maxRadius = 110;
    const maxValue = Math.max(...hourly, 1);

    // Draw reference circles
    [55, 82, 110].forEach(r => {
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', cx);
        circle.setAttribute('cy', cy);
        circle.setAttribute('r', r);
        circle.setAttribute('fill', 'none');
        circle.setAttribute('stroke', '#f0f0f0');
        circle.setAttribute('stroke-width', '1');
        svg.appendChild(circle);
    });

    // Draw hour slices
    hourly.forEach((count, hour) => {
        // Start at bottom (180°) and go counter-clockwise
        // Hour 0 (midnight) at 180° (bottom)
        // Hour 6 (6am) at 90° (left)
        // Hour 12 (noon) at 0° (top)
        // Hour 18 (6pm) at 270° (right)

        const angleStart = (180 + hour * 15) * Math.PI / 180;
        const angleEnd = (180 + (hour + 1) * 15) * Math.PI / 180;
        const angleMid = (angleStart + angleEnd) / 2;

        const radius = minRadius + (count / maxValue) * (maxRadius - minRadius);

        // Calculate slice path
        const x1 = cx + minRadius * Math.cos(angleStart);
        const y1 = cy + minRadius * Math.sin(angleStart);
        const x2 = cx + radius * Math.cos(angleStart);
        const y2 = cy + radius * Math.sin(angleStart);
        const x3 = cx + radius * Math.cos(angleEnd);
        const y3 = cy + radius * Math.sin(angleEnd);
        const x4 = cx + minRadius * Math.cos(angleEnd);
        const y4 = cy + minRadius * Math.sin(angleEnd);

        const largeArc = (angleEnd - angleStart > Math.PI) ? 1 : 0;

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        const d = `M ${x1} ${y1} L ${x2} ${y2} A ${radius} ${radius} 0 ${largeArc} 1 ${x3} ${y3} L ${x4} ${y4} A ${minRadius} ${minRadius} 0 ${largeArc} 0 ${x1} ${y1} Z`;

        path.setAttribute('d', d);
        path.setAttribute('fill', APP.getSliceColor(count));
        path.setAttribute('stroke', '#fff');
        path.setAttribute('stroke-width', '0.5');
        path.style.cursor = 'pointer';

        // Add hover tooltip for hour slice
        path.addEventListener('mouseenter', (e) => {
            APP.showHourTooltip(e, hour, count);
        });
        path.addEventListener('mousemove', (e) => {
            APP.updateTooltipPos(e);
        });
        path.addEventListener('mouseleave', () => {
            APP.hideTooltip();
        });

        svg.appendChild(path);

        // Add text label for observation count
        if (count > 0) {
            const textRadius = minRadius + (count / maxValue) * (maxRadius - minRadius) / 2;
            const textX = cx + textRadius * Math.cos(angleMid);
            const textY = cy + textRadius * Math.sin(angleMid);

            const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            text.setAttribute('x', textX);
            text.setAttribute('y', textY);
            text.setAttribute('text-anchor', 'middle');
            text.setAttribute('dominant-baseline', 'middle');
            text.setAttribute('font-size', '11');
            text.setAttribute('font-weight', 'bold');
            text.setAttribute('fill', '#000');
            text.setAttribute('pointer-events', 'none');
            text.textContent = count;

            svg.appendChild(text);
        }
    });

    // Update hour legend
    APP.updateHourLegend();
};

APP.updateHourLegend = () => {
    const legend = document.getElementById('hourLegend');
    legend.innerHTML = `
        <div class="hour-legend-item">
            <div class="hour-swatch" style="background: #ffffff; border: 1px solid #ddd;"></div>
            <span>0</span>
        </div>
        <div class="hour-legend-item">
            <div class="hour-swatch" style="background: #e6f2f7;"></div>
            <span>1-4</span>
        </div>
        <div class="hour-legend-item">
            <div class="hour-swatch" style="background: #b3d9e8;"></div>
            <span>5-9</span>
        </div>
        <div class="hour-legend-item">
            <div class="hour-swatch" style="background: #7db5d0;"></div>
            <span>10-19</span>
        </div>
        <div class="hour-legend-item">
            <div class="hour-swatch" style="background: #4a8cb0;"></div>
            <span>20-29</span>
        </div>
        <div class="hour-legend-item">
            <div class="hour-swatch" style="background: #2d6a8f;"></div>
            <span>30+</span>
        </div>
    `;
};

// Initialize the app
document.addEventListener('DOMContentLoaded', () => {
    APP.fetchObservations();
});
