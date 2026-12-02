/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        pantanoProfundo: '#2E3B2A',
        verdePantano: '#4A5D3A',
        verdeMusgo: '#6B7F4E',
        salvia: '#A9B88F',
        neblina: '#E9EDDF',
        crema: '#FAFBF5',
        turba: '#222A1F',
        ocre: '#B08A3E',
        ocreTexto: '#6F5513',
        ocreFondo: '#F4EAD0',
        terracota: '#A8402F',
        terracotaFondo: '#F7E3DE',
        aprobado: '#2F6B2B',
        aprobadoFondo: '#E1EDD8'
      }
    }
  },
  plugins: []
};
