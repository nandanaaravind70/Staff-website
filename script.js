// Staff authentication
let currentStaff = null;
let reports = [];
let map;
let markers = [];
let currentCompletionReport = null;
let staffModel = null; // For validating completion photos (lines WITHOUT trees)

// ========== CHENNAI STAFF CONFIGURATION ==========
const STAFF_DISTRICT = "Chennai";
const STAFF_REGION = "Chennai Region";
const STAFF_CENTER = [13.0827, 80.2707]; // Chennai center coordinates
const STAFF_ZOOM = 11;

// Check if staff is logged in
function checkAuth() {
    const staff = localStorage.getItem('currentStaff');
    if (!staff && !window.location.href.includes('login.html')) {
        window.location.href = 'login.html';
        return false;
    } else if (staff) {
        try {
            currentStaff = JSON.parse(staff);
            if (document.getElementById('staffName')) {
                document.getElementById('staffName').innerHTML = `Staff: ${currentStaff.id}<br><small style="font-size: 10px;">📍 ${currentStaff.district || STAFF_DISTRICT}</small>`;
            }
            return true;
        } catch (error) {
            console.error('Error parsing staff data:', error);
            localStorage.removeItem('currentStaff');
            window.location.href = 'login.html';
            return false;
        }
    }
    return false;
}

// Login handler
document.getElementById('loginForm')?.addEventListener('submit', function(e) {
    e.preventDefault();
    
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    const department = document.getElementById('department').value;
    const assignedArea = document.getElementById('assignedArea')?.value || '';
    
    if (username && password && department) {
        const staffData = {
            id: username,
            department: department,
            district: STAFF_DISTRICT,
            assignedArea: assignedArea,
            loginTime: new Date().toLocaleString()
        };
        
        localStorage.setItem('currentStaff', JSON.stringify(staffData));
        window.location.href = 'index.html';
    } else {
        alert('Please fill all fields');
    }
});

// Logout function
function logout() {
    localStorage.removeItem('currentStaff');
    window.location.href = 'login.html';
}

// Load staff model (trained to detect lines WITHOUT trees)
async function loadStaffModel() {
    try {
        staffModel = await tf.loadLayersModel('ml-model/model.json');
        console.log('✅ Staff model loaded successfully');
    } catch (error) {
        console.log('⚠️ No trained model found, using fallback detection');
        staffModel = null;
    }
}

// Load reports from shared data - FILTER BY CHENNAI ONLY
function loadReports() {
    if (!currentStaff) {
        console.error('No staff logged in');
        return;
    }
    
    const stored = localStorage.getItem('powerReports');
    const allReports = stored ? JSON.parse(stored) : [];
    
    // Filter to show ONLY Chennai district reports
    reports = allReports.filter(report => 
        report.district === STAFF_DISTRICT || 
        report.assignedDistrict === STAFF_DISTRICT
    );
    
    console.log(`Loaded ${reports.length} reports for ${STAFF_DISTRICT}`);
    updateStats();
    loadAreas();
    displayReports();
    initializeMap();
}

// Update statistics using filtered reports
function updateStats() {
    document.getElementById('totalReports').textContent = reports.length;
    document.getElementById('pendingCount').textContent = reports.filter(r => r.status === 'Pending' || r.status === 'pending').length;
    document.getElementById('progressCount').textContent = reports.filter(r => r.status === 'in-progress').length;
    document.getElementById('completedCount').textContent = reports.filter(r => r.status === 'completed').length;
}

// Load areas for filter (only Chennai areas)
function loadAreas() {
    const areas = [...new Set(reports.map(r => r.areaName))].filter(Boolean).sort();
    const select = document.getElementById('filterArea');
    if (!select) return;
    
    while (select.options.length > 1) {
        select.remove(1);
    }
    
    areas.forEach(area => {
        const option = document.createElement('option');
        option.value = area;
        option.textContent = area;
        select.appendChild(option);
    });
}

// Load districts for filter (only Chennai)
function loadDistricts() {
    const select = document.getElementById('filterDistrict');
    if (!select) return;
    
    while (select.options.length > 1) {
        select.remove(1);
    }
    
    // Only add Chennai
    const option = document.createElement('option');
    option.value = STAFF_DISTRICT;
    option.textContent = STAFF_DISTRICT;
    select.appendChild(option);
}

// Filter reports
function filterReports() {
    const area = document.getElementById('filterArea')?.value || 'all';
    const status = document.getElementById('filterStatus').value;
    const search = document.getElementById('searchInput').value.toLowerCase();
    
    let filtered = reports; // Already filtered by Chennai
    
    if (area !== 'all') {
        filtered = filtered.filter(r => r.areaName === area);
    }
    
    if (status !== 'all') {
        filtered = filtered.filter(r => r.status.toLowerCase() === status);
    }
    
    if (search) {
        filtered = filtered.filter(r => 
            (r.id && r.id.toLowerCase().includes(search)) ||
            (r.customerName && r.customerName.toLowerCase().includes(search)) ||
            (r.phoneNumber && r.phoneNumber.includes(search))
        );
    }
    
    displayReports(filtered);
    updateMapMarkers(filtered);
}

// Display reports in table
function displayReports(filteredReports = reports) {
    const tbody = document.getElementById('reportsBody');
    
    if (filteredReports.length === 0) {
        tbody.innerHTML = `<tr><td colspan="11" style="text-align: center;">No reports found for ${STAFF_DISTRICT} district</td></tr>`;
        return;
    }
    
    let html = '';
    filteredReports.reverse().forEach(report => {
        const statusClass = report.status === 'completed' ? 'status-completed' : 
                           report.status === 'in-progress' ? 'status-progress' : 'status-pending';
        
        const statusText = report.status === 'completed' ? '✅ Completed' :
                          report.status === 'in-progress' ? '🔄 In Progress' : '⏳ Pending';
        
        const completionBadge = report.completionImage ? ' <span class="completion-badge">📸 Proof</span>' : '';
        
        html += `
            <tr>
                <td><strong>${report.id || 'N/A'}</strong></td>
                <td>${report.date || 'N/A'}</td>
                <td>${report.customerName || 'N/A'}</td>
                <td>${report.phoneNumber || 'N/A'}</td>
                <td>${report.areaName || 'N/A'}</td>
                <td>${report.streetName || report.location || 'N/A'}</td>
                <td>${report.description ? report.description.substring(0, 30) + '...' : 'N/A'}</td>
                <td>
                    ${report.image ? 
                        `<img src="${report.image}" class="image-thumb" onclick="viewImage('${report.image}')">` : 
                        'No image'}
                </td>
                <td><span class="status-badge ${statusClass}">${statusText}${completionBadge}</span></td>
                <td>
                    <button class="action-btn view-btn" onclick="viewReportDetails('${report.id}')">👁️ View</button>
                    ${report.status !== 'completed' ? 
                        `<button class="action-btn edit-btn" onclick="openStatusModal('${report.id}')">✏️ Update</button>
                         <button class="action-btn complete-btn" onclick="openCompletionModal('${report.id}')">✅ Complete</button>` : 
                        ''
                    }
                </td>
            </tr>
        `;
    });
    
    tbody.innerHTML = html;
}

// Initialize map centered on Chennai
function initializeMap() {
    if (!document.getElementById('staffMap')) return;
    
    map = L.map('staffMap').setView(STAFF_CENTER, STAFF_ZOOM);
    
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
    }).addTo(map);
    
    updateMapMarkers(reports);
}

// Update map markers
function updateMapMarkers(reportsToShow) {
    if (!map) return;
    
    markers.forEach(marker => map.removeLayer(marker));
    markers = [];
    
    reportsToShow.forEach(report => {
        if (report.latitude && report.longitude) {
            const markerColor = report.status === 'completed' ? 'green' :
                               report.status === 'in-progress' ? 'blue' : 'red';
            
            const marker = L.marker([report.latitude, report.longitude], {
                icon: L.divIcon({
                    className: 'custom-marker',
                    html: `<div style="background-color: ${markerColor}; width: 20px; height: 20px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 5px rgba(0,0,0,0.3);"></div>`
                })
            }).addTo(map);
            
            marker.bindPopup(`
                <b>${report.id}</b><br>
                ${report.customerName}<br>
                ${report.areaName}<br>
                Status: ${report.status}<br>
                <button onclick="viewReportDetails('${report.id}')" style="margin-top:5px; padding:3px 10px; background: #667eea; color: white; border: none; border-radius: 3px; cursor: pointer;">View Details</button>
            `);
            
            markers.push(marker);
        }
    });
}

// View report details
function viewReportDetails(reportId) {
    const report = reports.find(r => r.id === reportId);
    if (!report) return;
    
    const modal = document.getElementById('statusModal');
    
    if (report.status === 'completed') {
        document.getElementById('modalReportDetails').innerHTML = `
            <div style="text-align: center; margin-bottom: 20px;">
                <span style="background: #d4edda; color: #155724; padding: 8px 20px; border-radius: 20px; font-weight: bold;">✅ COMPLETED</span>
            </div>
            
            <div style="background: #f8f9fa; padding: 15px; border-radius: 8px; margin-bottom: 15px;">
                <h4 style="color: #333; margin-bottom: 10px;">📋 STAFF COMPLETION REPORT</h4>
                <p><strong>Completed By:</strong> ${report.completedBy || 'Unknown'}</p>
                <p><strong>Department:</strong> ${currentStaff?.department || 'N/A'}</p>
                <p><strong>Completion Date:</strong> ${report.completedAt || 'N/A'}</p>
                <p><strong>Work Remarks:</strong> ${report.completionRemark || 'No remarks'}</p>
            </div>
            
            <div style="margin-top: 15px;">
                <h4 style="color: #333; margin-bottom: 10px;">📸 PROOF PHOTO (After Fix)</h4>
                ${report.completionImage ? 
                    `<img src="${report.completionImage}" style="max-width: 100%; max-height: 300px; border-radius: 8px; border: 3px solid #43e97b;" onclick="window.open(this.src)">` : 
                    '<p>No proof photo available</p>'}
            </div>
            
            <div style="margin-top: 20px; padding: 10px; background: #e8f4f8; border-radius: 8px;">
                <p><strong>Report ID:</strong> ${report.id}</p>
                <p><strong>Original Issue Date:</strong> ${report.date}</p>
            </div>
        `;
    } else {
        document.getElementById('modalReportDetails').innerHTML = `
            <div style="background: #f8f9fa; padding: 15px; border-radius: 8px;">
                <p><strong>Report ID:</strong> ${report.id}</p>
                <p><strong>Customer:</strong> ${report.customerName}</p>
                <p><strong>Phone:</strong> ${report.phoneNumber}</p>
                <p><strong>District:</strong> ${report.district}</p>
                <p><strong>Area:</strong> ${report.areaName}</p>
                <p><strong>Street:</strong> ${report.streetName}</p>
                <p><strong>Description:</strong> ${report.description}</p>
                <p><strong>Submitted:</strong> ${report.date}</p>
                ${report.image ? `<p><strong>Original Image:</strong> <br><img src="${report.image}" style="max-width: 200px; border-radius: 5px;" onclick="window.open(this.src)"></p>` : ''}
            </div>
        `;
    }
    
    if (report.status === 'completed') {
        document.getElementById('newStatus').style.display = 'none';
        document.getElementById('staffRemark').style.display = 'none';
        document.querySelector('.update-btn').style.display = 'none';
    } else {
        document.getElementById('newStatus').style.display = 'block';
        document.getElementById('staffRemark').style.display = 'block';
        document.querySelector('.update-btn').style.display = 'block';
        document.getElementById('newStatus').value = report.status;
    }
    
    modal.style.display = 'block';
    modal.dataset.reportId = reportId;
}

// Open status modal
function openStatusModal(reportId) {
    const report = reports.find(r => r.id === reportId);
    if (report && report.status !== 'completed') {
        viewReportDetails(reportId);
    } else {
        alert('Completed reports cannot be updated. View the completion report instead.');
    }
}

// Update report status
function updateStatus() {
    const modal = document.getElementById('statusModal');
    const reportId = modal.dataset.reportId;
    const newStatus = document.getElementById('newStatus').value;
    const remark = document.getElementById('staffRemark').value;
    
    const reportIndex = reports.findIndex(r => r.id === reportId);
    if (reportIndex !== -1) {
        if (reports[reportIndex].status === 'completed') {
            alert('Completed reports cannot be updated');
            closeModal();
            return;
        }
        
        reports[reportIndex].status = newStatus;
        reports[reportIndex].staffRemark = remark;
        reports[reportIndex].updatedBy = currentStaff?.id;
        reports[reportIndex].updatedAt = new Date().toLocaleString();
        
        localStorage.setItem('powerReports', JSON.stringify(reports));
        
        updateStats();
        filterReports();
        
        closeModal();
        alert('Status updated successfully!');
    }
}

// Close modal
function closeModal() {
    document.getElementById('statusModal').style.display = 'none';
    document.getElementById('staffRemark').value = '';
    document.getElementById('newStatus').style.display = 'block';
    document.getElementById('staffRemark').style.display = 'block';
    document.querySelector('.update-btn').style.display = 'block';
}

// ========== COMPLETION FUNCTIONS ==========

// Convert image to tensor for model prediction
async function imageToTensor(imageSrc) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = 64;
            canvas.height = 64;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, 64, 64);
            
            const tensor = tf.browser.fromPixels(canvas)
                .toFloat()
                .div(tf.scalar(255))
                .expandDims(0);
            
            resolve(tensor);
        };
        img.src = imageSrc;
    });
}

// ========== STRICT VALIDATION - ONLY ACCEPTS POWER LINES WITHOUT TREES ==========
async function validateCompletionImage(file) {
    return new Promise(async (resolve) => {
        // Create status div if not exists
        let statusDiv = document.getElementById('completionValidationStatus');
        if (!statusDiv) {
            statusDiv = document.createElement('div');
            statusDiv.id = 'completionValidationStatus';
            statusDiv.className = 'validation-status';
            const previewDiv = document.getElementById('completionImagePreview');
            if (previewDiv) {
                previewDiv.parentNode.insertBefore(statusDiv, previewDiv.nextSibling);
            }
        }
        
        statusDiv.innerHTML = '🔍 Analyzing image...';
        statusDiv.style.display = 'block';
        statusDiv.style.background = '#fff3cd';
        statusDiv.style.color = '#856404';
        
        // If ML model is loaded, use it
        if (staffModel) {
            try {
                const imageUrl = URL.createObjectURL(file);
                const tensor = await imageToTensor(imageUrl);
                
                // Get prediction
                const prediction = staffModel.predict(tensor);
                const result = await prediction.data();
                const confidence = result[0] * 100;
                
                URL.revokeObjectURL(imageUrl);
                tensor.dispose();
                
                // STAFF MODEL: Should detect lines WITHOUT trees
                // High confidence (>70%) means lines without trees detected - ACCEPT
                if (confidence > 70) {
                    statusDiv.innerHTML = `✅ VALID: Power lines without trees detected (${confidence.toFixed(1)}% confidence)`;
                    statusDiv.style.background = '#d4edda';
                    statusDiv.style.color = '#155724';
                    resolve(true);
                } 
                // Medium confidence - reject to be safe
                else if (confidence > 40) {
                    statusDiv.innerHTML = `❌ REJECTED: Trees may still be present (${confidence.toFixed(1)}% confidence)`;
                    statusDiv.style.background = '#f8d7da';
                    statusDiv.style.color = '#721c24';
                    resolve(false);
                }
                // Low confidence - no lines detected or other issues
                else {
                    statusDiv.innerHTML = `❌ REJECTED: No power lines detected or image unclear (${confidence.toFixed(1)}% confidence)`;
                    statusDiv.style.background = '#f8d7da';
                    statusDiv.style.color = '#721c24';
                    resolve(false);
                }
            } catch (error) {
                console.error('Model error:', error);
                fallbackValidation(file, statusDiv, resolve);
            }
        } else {
            // Use fallback if no model
            fallbackValidation(file, statusDiv, resolve);
        }
    });
}

// Fallback validation using color analysis
function fallbackValidation(file, statusDiv, resolve) {
    const img = new Image();
    img.src = URL.createObjectURL(file);
    
    img.onload = function() {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0);
        
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;
        
        let greenPixels = 0;
        let darkPixels = 0;
        let totalPixels = canvas.width * canvas.height;
        
        // Sample pixels
        for (let i = 0; i < data.length; i += 40) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            
            // Count green (trees/vegetation)
            if (g > r && g > b && g > 100) {
                greenPixels++;
            }
            
            // Count dark (power lines/poles)
            if (r < 80 && g < 80 && b < 80) {
                darkPixels++;
            }
        }
        
        const greenPercentage = (greenPixels / (totalPixels / 40)) * 100;
        const darkPercentage = (darkPixels / (totalPixels / 40)) * 100;
        
        console.log('Fallback validation:', { 
            green: greenPercentage.toFixed(1) + '%', 
            dark: darkPercentage.toFixed(1) + '%' 
        });
        
        // ACCEPT only if: Lines present AND very little green
        if (darkPercentage > 5 && greenPercentage < 5) {
            statusDiv.innerHTML = `✅ VALID: Power lines present, no trees detected`;
            statusDiv.style.background = '#d4edda';
            statusDiv.style.color = '#155724';
            URL.revokeObjectURL(img.src);
            resolve(true);
        } 
        else if (greenPercentage > 10) {
            statusDiv.innerHTML = `❌ REJECTED: Trees detected (${greenPercentage.toFixed(1)}% green)`;
            statusDiv.style.background = '#f8d7da';
            statusDiv.style.color = '#721c24';
            URL.revokeObjectURL(img.src);
            resolve(false);
        }
        else if (darkPercentage < 3) {
            statusDiv.innerHTML = `❌ REJECTED: No power lines detected`;
            statusDiv.style.background = '#f8d7da';
            statusDiv.style.color = '#721c24';
            URL.revokeObjectURL(img.src);
            resolve(false);
        }
        else {
            statusDiv.innerHTML = `❌ REJECTED: Image unclear or mixed content`;
            statusDiv.style.background = '#f8d7da';
            statusDiv.style.color = '#721c24';
            URL.revokeObjectURL(img.src);
            resolve(false);
        }
    };
    
    img.onerror = function() {
        statusDiv.innerHTML = '❌ Error loading image';
        statusDiv.style.background = '#f8d7da';
        statusDiv.style.color = '#721c24';
        resolve(false);
    };
}

// Open completion modal
function openCompletionModal(reportId) {
    const report = reports.find(r => r.id === reportId);
    if (!report) return;
    
    if (report.status === 'completed') {
        alert('This report is already completed!');
        return;
    }
    
    currentCompletionReport = report;
    
    // Set default date to now
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    
    document.getElementById('completionDate').value = `${year}-${month}-${day}T${hours}:${minutes}`;
    
    document.getElementById('completionReportDetails').innerHTML = `
        <p><strong>Report ID:</strong> ${report.id}</p>
        <p><strong>Customer:</strong> ${report.customerName}</p>
        <p><strong>Location:</strong> ${report.areaName}, ${report.streetName}</p>
        <p><strong>Original Issue:</strong> ${report.description}</p>
    `;
    
    // Reset button state
    const completeBtn = document.querySelector('#completionModal .complete-btn');
    if (completeBtn) {
        completeBtn.disabled = true;
        completeBtn.style.opacity = '0.5';
    }
    
    document.getElementById('completionModal').style.display = 'block';
}

// Close completion modal
function closeCompletionModal() {
    document.getElementById('completionModal').style.display = 'none';
    document.getElementById('completionImage').value = '';
    document.getElementById('completionImagePreview').style.display = 'none';
    document.getElementById('completionRemark').value = '';
    
    const statusDiv = document.getElementById('completionValidationStatus');
    if (statusDiv) {
        statusDiv.style.display = 'none';
    }
    
    // Reset button
    const completeBtn = document.querySelector('#completionModal .complete-btn');
    if (completeBtn) {
        completeBtn.disabled = true;
        completeBtn.style.opacity = '0.5';
    }
    
    currentCompletionReport = null;
    console.log('Completion modal closed');
}

// ========== FIXED PREVIEW FUNCTION ==========
async function previewCompletionImage() {
    console.log('Preview function called');
    
    const preview = document.getElementById('completionImagePreview');
    const file = document.getElementById('completionImage').files[0];
    const completeBtn = document.querySelector('#completionModal .complete-btn');
    
    if (!file) {
        preview.style.display = 'none';
        if (completeBtn) {
            completeBtn.disabled = true;
            completeBtn.style.opacity = '0.5';
        }
        return;
    }
    
    console.log('File selected:', file.name);
    
    // Show preview
    const reader = new FileReader();
    reader.onload = async function(e) {
        preview.innerHTML = `<img src="${e.target.result}" alt="Completion Proof" style="max-width: 100%;">`;
        preview.style.display = 'block';
        
        // Disable button during validation
        if (completeBtn) {
            completeBtn.disabled = true;
            completeBtn.style.opacity = '0.5';
            console.log('Button disabled for validation');
        }
        
        // Validate the image
        console.log('Starting validation...');
        const isValid = await validateCompletionImage(file);
        console.log('Validation result:', isValid ? '✅ VALID' : '❌ INVALID');
        
        // Enable button if validation passed
        if (completeBtn) {
            if (isValid) {
                completeBtn.disabled = false;
                completeBtn.style.opacity = '1';
                console.log('✅ Button ENABLED');
            } else {
                completeBtn.disabled = true;
                completeBtn.style.opacity = '0.5';
                console.log('❌ Button DISABLED');
            }
        }
    };
    reader.readAsDataURL(file);
}

// ========== SUBMIT FUNCTION ==========
function submitCompletion() {
    console.log('Submit button clicked');
    
    if (!currentCompletionReport) {
        alert('No report selected. Please try again.');
        return;
    }
    
    const imageFile = document.getElementById('completionImage').files[0];
    if (!imageFile) {
        alert('Please select an image first!');
        return;
    }
    
    // Final validation check before submission
    validateCompletionImage(imageFile).then(isValid => {
        if (!isValid) {
            alert('❌ Cannot submit: Image must show power lines with NO trees touching');
            return;
        }
        
        const remark = document.getElementById('completionRemark')?.value || '';
        const completionDate = document.getElementById('completionDate')?.value || '';
        
        const btn = document.querySelector('#completionModal .complete-btn');
        if (!btn) return;
        
        const originalText = btn.innerText;
        btn.innerText = '⏳ Saving...';
        btn.disabled = true;
        
        const reader = new FileReader();
        
        reader.onload = function(e) {
            console.log('Image loaded, processing report...');
            
            // Find the report in the array
            let reportFound = false;
            for (let i = 0; i < reports.length; i++) {
                if (reports[i].id === currentCompletionReport.id) {
                    console.log('Found report at index:', i);
                    
                    // Update the report with completion data
                    reports[i].status = 'completed';
                    reports[i].completedBy = currentStaff?.id || 'Staff';
                    reports[i].completedAt = completionDate || new Date().toLocaleString();
                    reports[i].completionRemark = remark || 'Work completed';
                    reports[i].completionImage = e.target.result;
                    reports[i].completedDate = new Date().toLocaleString();
                    
                    reportFound = true;
                    break;
                }
            }
            
            if (reportFound) {
                // Save to localStorage
                localStorage.setItem('powerReports', JSON.stringify(reports));
                console.log('Data saved to localStorage');
                
                // Update the UI
                updateStats();
                filterReports();
                
                // Show success message
                alert('✅ Report completed successfully!');
                
                // Close modal and refresh display
                closeCompletionModal();
                displayReports();
                updateMapMarkers(reports);
            } else {
                console.error('Report not found with ID:', currentCompletionReport.id);
                alert('Error: Report not found. Please refresh and try again.');
            }
            
            btn.innerText = originalText;
            btn.disabled = false;
        };
        
        reader.onerror = function(error) {
            console.error('Error reading file:', error);
            alert('Error reading image file. Please try again.');
            btn.innerText = originalText;
            btn.disabled = false;
        };
        
        reader.readAsDataURL(imageFile);
    });
}

// View full image
function viewImage(imageSrc) {
    const modal = document.getElementById('statusModal');
    document.getElementById('modalReportDetails').innerHTML = `
        <img src="${imageSrc}" style="max-width: 100%; max-height: 400px; border-radius: 8px;" onclick="window.open(this.src)">
        <p style="text-align: center; margin-top: 10px;"><button onclick="closeModal()" style="padding: 5px 15px;">Close</button></p>
    `;
    document.querySelector('.update-btn').style.display = 'none';
    modal.style.display = 'block';
}

// Export to Excel (only Chennai reports)
function exportToExcel() {
    let csv = 'Report ID,Date,Customer Name,Phone,Area,Street,Description,Status,Completed By,Completed Date,Completion Remarks\n';
    
    reports.forEach(report => {
        csv += `"${report.id}","${report.date}","${report.customerName}","${report.phoneNumber}","${report.areaName}","${report.streetName || report.location}","${report.description}","${report.status}","${report.completedBy || ''}","${report.completedAt || ''}","${report.completionRemark || ''}"\n`;
    });
    
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chennai-reports-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
}

// ========== FIXED INITIALIZATION ==========
function initializeApp() {
    console.log('Initializing app for staff:', currentStaff?.id);
    if (!currentStaff) {
        console.error('No staff logged in');
        window.location.href = 'login.html';
        return;
    }
    
    loadReports();
    loadStaffModel();
    loadDistricts();
    setInterval(loadReports, 30000);
}

// Check authentication and initialize
if (!window.location.href.includes('login.html')) {
    // Load staff from localStorage immediately
    const staffData = localStorage.getItem('currentStaff');
    
    if (staffData) {
        try {
            currentStaff = JSON.parse(staffData);
            console.log('Staff loaded from localStorage:', currentStaff.id);
            
            // Update staff name display if element exists
            if (document.getElementById('staffName')) {
                document.getElementById('staffName').innerHTML = `Staff: ${currentStaff.id}<br><small style="font-size: 10px;">📍 ${currentStaff.district || STAFF_DISTRICT}</small>`;
            }
            
            // Initialize when DOM is ready
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', initializeApp);
            } else {
                // DOM already loaded, initialize immediately
                initializeApp();
            }
        } catch (error) {
            console.error('Error parsing staff data:', error);
            localStorage.removeItem('currentStaff');
            window.location.href = 'login.html';
        }
    } else {
        console.log('No staff data found, redirecting to login');
        window.location.href = 'login.html';
    }
}

// Close modals when clicking outside
window.onclick = function(event) {
    const statusModal = document.getElementById('statusModal');
    const completionModal = document.getElementById('completionModal');
    const proofModal = document.getElementById('proofModal');
    
    if (event.target == statusModal) {
        closeModal();
    }
    if (event.target == completionModal) {
        closeCompletionModal();
    }
    if (event.target == proofModal) {
        document.getElementById('proofModal').style.display = 'none';
    }
}

// Debug function to check reports
window.checkReports = function() {
    console.log('Chennai Reports:', reports);
    console.log('Current Staff:', currentStaff);
    console.log('All Reports in DB:', JSON.parse(localStorage.getItem('powerReports')));
    alert(`Found ${reports.length} reports for Chennai`);
};

// Make sure the function is globally available
window.submitCompletion = submitCompletion;
console.log('Chennai Staff Website initialized - Only showing Chennai reports');