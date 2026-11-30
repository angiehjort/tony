const matrix = require("sense-hat-led");

class Base {

    constructor(name=""){
        this.name = name;
        this.apps = [];
        this.cycling = false;
    }

    register(app){
        this.apps.push(app);
        return this;
    }

    cycle(){
        let queue = [];
        const _this = this;
        this.cycling = true;
        function next(){
            if(!_this.cycling) return;
            if(queue.length) {
                queue.pop().render().then(next);
            } else {
                queue = _this.apps.concat();
                next();
            }
        }
        next();
        return this;
    }

    stopCycle(){
      this.cycling = false;
      return this;
    }

    showMenu(){
      const array = Array.from({ length: 64 }, (_, i) => i);
      matrix.setPixels(array.map(d => this.apps[d] ? this.apps[d].getIcon() : [0,0,0]));
    }

    showCursor(){
      
    }

    
}


module.exports = Base;
