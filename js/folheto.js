document.getElementById('pr').onclick = function () { try { window.print(); } catch (e) { /* use Ctrl+P */ } };
try { var n = localStorage.getItem('pedeai.folheto.wa'); if (n) document.getElementById('wa').textContent = n; } catch (e) { /* ignora */ }
document.getElementById('wa').addEventListener('input', function (e) { try { localStorage.setItem('pedeai.folheto.wa', e.target.textContent); } catch (x) { /* ignora */ } });
