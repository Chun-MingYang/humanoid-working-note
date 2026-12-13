# How Much a Real-Time Low-Pass Delays the Knee Torque

A low-pass filter that runs in real time can only use past samples, so its output arrives late. The plot compares two versions of the same second-order Butterworth low-pass on the estimated left knee torque from one march. The real-time version runs forward once. The zero-phase version runs forward and then backward, which cancels the delay but needs the whole recording. Use the sliders to change the cutoff frequency and to move the zoom window. Tick the box to shift the real-time curve back by the measured delay and see what difference is left.

<iframe src="../../doc/knee_torque_filter_delay.html" title="Real-time vs zero-phase low-pass on left knee torque" style="width:100%;height:780px;border:0" onload="try{this.style.height=this.contentDocument.documentElement.scrollHeight+20+'px'}catch(e){}"></iframe>
