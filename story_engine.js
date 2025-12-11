import confetti from 'canvas-confetti';

export class StoryEngine {
    constructor(containerId, progressId, slidesData) {
        this.container = document.getElementById(containerId);
        this.progressContainer = document.getElementById(progressId);
        this.slidesData = slidesData;
        this.currentIndex = 0;
        this.timer = null;
        this.duration = 5000; // 5s per slide
        this.isPaused = false;
        this.locked = false; // Prevents navigation if true

        this.renderStructure();
    }

    setLocked(isLocked) {
        this.locked = isLocked;
    }

    renderStructure() {
        // Clear containers
        this.container.innerHTML = '';
        this.progressContainer.innerHTML = '';

        // Create HTML for slides and progress bars
        this.slidesData.forEach((slideData, index) => {
            // 1. Progress Bar
            const bar = document.createElement('div');
            bar.className = 'progress-bar';
            const fill = document.createElement('div');
            fill.className = 'progress-fill';
            fill.id = `fill-${index}`;
            bar.appendChild(fill);
            this.progressContainer.appendChild(bar);

            // 2. Slide
            const slide = document.createElement('div');
            slide.className = 'slide';
            slide.id = `slide-${index}`;

            // Background effect (gradient based on content)
            slide.style.background = `radial-gradient(circle at 50% 50%, ${slideData.color || '#00ff9d'}22, transparent 80%)`;

            slide.innerHTML = `
                <div class="slide-content">
                    ${slideData.html}
                </div>
            `;
            this.container.appendChild(slide);
        });
    }

    start() {
        this.showSlide(0);
    }

    showSlide(index) {
        if (index < 0 || index >= this.slidesData.length) return;

        // Unlock when changing slides (reset state)
        this.locked = false;

        // Reset all progress bars
        for (let i = 0; i < this.slidesData.length; i++) {
            const fill = document.getElementById(`fill-${i}`);
            const slide = document.getElementById(`slide-${i}`);

            slide.classList.remove('active');

            if (i < index) {
                fill.style.width = '100%';
                fill.style.transition = 'none';
            } else {
                fill.style.width = '0%';
                fill.style.transition = 'none';
            }
        }

        // Activate current
        this.currentIndex = index;
        const currentSlide = document.getElementById(`slide-${index}`);
        currentSlide.classList.add('active');

        // Execute slide specific hooks (like triggers for confetti)
        if (this.slidesData[index].onShow) {
            this.slidesData[index].onShow();
        }

        // Start progress
        this.startProgress();
    }

    startProgress() {
        if (this.timer) clearInterval(this.timer);

        const currentSlideDuration = this.slidesData[this.currentIndex].duration || this.duration;

        const fill = document.getElementById(`fill-${this.currentIndex}`);
        fill.style.transition = `width ${currentSlideDuration}ms linear`;

        // Force reflow
        fill.offsetHeight; 

        requestAnimationFrame(() => {
             fill.style.width = '100%';
        });

        this.timer = setTimeout(() => {
            this.next();
        }, currentSlideDuration);
    }

    next() {
        if (this.locked) return; // Prevent next if locked
        if (this.currentIndex < this.slidesData.length - 1) {
            this.showSlide(this.currentIndex + 1);
        } else {
            // Loop or stop? Let's stop at last slide
        }
    }

    prev() {
        if (this.locked) return; // Prevent prev if locked (optional, usually safer to allow back, but per request locked until answered)
        if (this.currentIndex > 0) {
            this.showSlide(this.currentIndex - 1);
        } else {
            this.showSlide(0); // Restart
        }
    }

    pause() {
        // Advanced implementation would pause animation state
        // For now, simpler implementation: just stop timer
        clearTimeout(this.timer);
        const fill = document.getElementById(`fill-${this.currentIndex}`);
        const computedWidth = window.getComputedStyle(fill).width;
        fill.style.width = computedWidth;
        fill.style.transition = 'none';
        this.isPaused = true;
    }

    resume() {
        if (!this.isPaused) return;
        // This simple version restarts the slide timing for simplicity in this constrained environment
        this.showSlide(this.currentIndex);
        this.isPaused = false;
    }
}